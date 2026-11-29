// Key Rush: the hero's game. Everything it reads from the keyboard goes through shortcutter: its own
// `game` context pauses the page's shortcuts, phases time the held notes, and the lane keys are a
// keymap, so players replace the defaults with keys they record, conflicts are caught, and the
// changes are saved as `keymap.overrides()` (see the privacy page).
import type { Shortcutter } from 'shortcutter';
import { createKeymap, KeymapConflictError } from 'shortcutter/keymap';
import { recordShortcut } from 'shortcutter/record';
import { keycap, keycaps, labelsOf, shortcutText } from './keycaps';
import { BASS, CREDIT, frequency, LENGTH, MELODY } from './music';
import { createSound } from './sound';

/** Milliseconds a note falls before it reaches the line, and one beat. */
const TRAVEL = 3600;
/** One beat of the music: 88 beats a minute. */
const BEAT = 680;
/** How far off a hit may be, in milliseconds, and what it is worth. */
const GRADES = [
  { within: 70, name: 'perfect', points: 300 },
  { within: 140, name: 'good', points: 200 },
  { within: 240, name: 'ok', points: 100 },
] as const;
const WINDOW = GRADES.at(-1)!.within;

/** Where the chosen keys and the sound setting are kept. Listed on the privacy page. */
const STORAGE_KEY = 'shortcutter:key-rush';

type Saved = { overrides?: Record<string, string[]>; muted?: boolean };

function load(): Saved {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Saved;
  } catch {
    return {};
  }
}

type Kind = 'tap' | 'hold';
type Note = {
  lane: number;
  kind: Kind;
  /** The melody note it plays when hit, in hertz. */
  pitch: number;
  /** When the note reaches the line, in `performance.now()` time. */
  at: number;
  /** Hold notes: how long to hold, in milliseconds. */
  hold: number;
  el: HTMLElement;
  state: 'falling' | 'held' | 'hit' | 'missed';
};

const LANES = ['lane1', 'lane2', 'lane3', 'lane4'] as const;
type Lane = (typeof LANES)[number];

export type Game = { open: () => void; close: () => void };

export function createGame(shortcutter: Shortcutter, dialog: HTMLDialogElement): Game {
  const $ = <T extends Element>(selector: string) => dialog.querySelector<T>(selector)!;
  const lanes = [...dialog.querySelectorAll<HTMLElement>('[data-lane]')];
  const scoreEl = $<HTMLElement>('[data-game-score]');
  const comboEl = $<HTMLElement>('[data-game-combo]');
  const pausedEl = $<HTMLElement>('[data-game-paused]');
  const logEl = $<HTMLOListElement>('[data-game-log]');
  const startEl = $<HTMLElement>('[data-game-start]');
  const field = $<HTMLElement>('[data-game-field]');
  const targets = [...dialog.querySelectorAll<HTMLElement>('[data-target]')];
  const rebindButtons = [...dialog.querySelectorAll<HTMLButtonElement>('[data-rebind]')];
  const rebindMsg = $<HTMLElement>('[data-rebind-msg]');
  const rebindCode = $<HTMLElement>('[data-rebind-code]');
  const soundButton = $<HTMLButtonElement>('[data-game-sound]');
  $('[data-game-credit]').textContent = CREDIT;
  const saved = load();
  const sound = createSound(saved.muted ?? false);

  let notes: Note[] = [];
  let before: string[] = [];
  let frame = 0;
  /** When the next pass of the melody starts, and the bass notes still to play. */
  let nextLoop = 0;
  let bass: { at: number; pitch: number }[] = [];
  let pausedAt = 0;
  /** Whether the player started the game with Space (and has not paused it). */
  let running = false;
  let score = 0;
  let combo = 0;
  /** The sound of each held note. */
  const sustains: (() => void)[] = [];
  let recording: AbortController | undefined;
  /** Notes that fall by before the first key press are not logged as misses. */
  let playing = false;
  let unsubscribe = () => {};

  const setScore = () => {
    scoreEl.textContent = score.toLocaleString('en');
    comboEl.textContent = `×${combo}`;
  };

  function log(keys: string, what: string, timing = ''): void {
    const item = document.createElement('li');

    item.innerHTML = '<span class="log-keys"></span><span></span><span class="log-timing"></span>';
    item.children[0]!.textContent = keys;
    item.children[1]!.textContent = what;
    item.children[2]!.textContent = timing;
    if (what.startsWith('miss')) item.classList.add('is-miss');
    logEl.prepend(item);
    while (logEl.children.length > 7) logEl.lastElementChild!.remove();
  }

  const offset = (ms: number) =>
    `${ms > 0 ? '+' : ms < 0 ? '−' : '±'}${Math.abs(Math.round(ms))} ms`;

  /* ---------- Notes ---------- */

  function noteLabel(note: Note): void {
    const keys = keymap.keys(LANES[note.lane]!)[0];
    const caps = keys ? labelsOf(keys).map((label) => keycap(label, 'note-cap')) : [];

    note.el.replaceChildren(...caps, note.kind === 'hold' ? ' · hold' : '');
  }

  /** One pass of the melody: a note per melody note, held for half notes, and the bass line. */
  function spawnLoop(start: number): void {
    for (const { beat, beats, pitch, lane } of MELODY) {
      const kind: Kind = beats >= 2 ? 'hold' : 'tap';
      const el = document.createElement('span');
      const note: Note = {
        lane,
        kind,
        pitch: frequency(pitch),
        at: start + beat * BEAT,
        hold: kind === 'hold' ? (beats - 0.5) * BEAT : 0,
        el,
        state: 'falling',
      };

      el.className = `note note-${kind}`;
      noteLabel(note);
      lanes[lane]!.append(el);
      notes.push(note);
    }
    for (const [beat, pitch] of BASS)
      bass.push({ at: start + beat * BEAT, pitch: frequency(pitch) });
  }

  function tick(now: number): void {
    const line = field.clientHeight - 72;
    const speed = line / TRAVEL;

    if (now + TRAVEL > nextLoop - BEAT) {
      spawnLoop(nextLoop);
      nextLoop += LENGTH * BEAT;
    }
    // The bass plays by itself and keeps the time.
    while (bass[0] && bass[0].at <= now) sound.bass(bass.shift()!.pitch);

    for (const note of notes) {
      if (note.state === 'falling' && now > note.at + WINDOW) miss(note, 'miss · too late');
      if (note.state === 'held' && now > note.at + note.hold + WINDOW) finishHold(note, now);

      const height = Math.max(28, note.hold * speed);
      const bottom = (note.at - now) * speed; // distance of the note's start above the line

      note.el.style.height = `${height}px`;
      note.el.style.transform = `translateY(${line - bottom - height}px)`;
    }

    // The target box of a lane lights up while a note can be hit, brighter in the perfect window.
    targets.forEach((target, lane) => {
      const near = notes
        .filter((n) => n.lane === lane && n.state === 'falling')
        .reduce((best, n) => Math.min(best, Math.abs(n.at - now)), Infinity);

      target.classList.toggle('is-ready', near <= WINDOW);
      target.classList.toggle('is-now', near <= GRADES[0].within);
    });

    notes = notes.filter((note) => {
      const gone = note.at + note.hold < now - TRAVEL / 2;

      if (gone) note.el.remove();
      return !gone;
    });
    frame = requestAnimationFrame(tick);
  }

  function pause(): void {
    if (pausedAt) return;
    pausedAt = performance.now();
    cancelAnimationFrame(frame);
    // A held note ends where it is, and every sound fades out.
    notes.filter((n) => n.state === 'held').forEach((n) => finishHold(n, pausedAt));
    sound.silence();
  }

  function resume(): void {
    if (!pausedAt || !dialog.open) return;
    const paused = performance.now() - pausedAt;

    notes.forEach((note) => (note.at += paused));
    bass.forEach((note) => (note.at += paused));
    nextLoop += paused;
    pausedAt = 0;
    frame = requestAnimationFrame(tick);
  }

  const stateEl = $<HTMLElement>('[data-game-state]');

  /** Space starts the game, pauses it and goes on. */
  function togglePlay(): void {
    if (recording) return;
    running = !running;
    startEl.hidden = running;
    stateEl.textContent = 'Paused · Space to go on';
    if (running) resume();
    else pause();
  }

  /* ---------- Hits ---------- */

  const laneText = (lane: number) => shortcutText(keymap.keys(LANES[lane]!)[0] ?? '');

  /** Flashes a lane's target with the grade: a shine for perfect, a red blink for a miss. */
  function flash(lane: number, grade: string, label = grade): void {
    const target = targets[lane]!;

    target.dataset.flash = '';
    void target.offsetWidth; // restart the animation
    target.dataset.flash = grade;
    target.querySelector('[data-grade]')!.textContent = label;
  }

  function miss(note: Note, what: string): void {
    note.state = 'missed';
    note.el.classList.add('is-missed');
    combo = 0;
    setScore();
    sustains[note.lane]?.();
    if (playing) {
      sound.miss();
      flash(note.lane, 'miss');
      log(laneText(note.lane), what);
    }
  }

  function hit(lane: number): Note | undefined {
    const now = performance.now();
    const note = notes
      .filter((n) => n.lane === lane && n.state === 'falling' && Math.abs(n.at - now) <= WINDOW)
      .sort((a, b) => Math.abs(a.at - now) - Math.abs(b.at - now))[0];

    playing = true;
    if (!note) {
      combo = 0;
      setScore();
      sound.miss();
      flash(lane, 'miss');
      log(laneText(lane), 'miss · no note');
      return undefined;
    }

    const grade = GRADES.find((g) => Math.abs(now - note.at) <= g.within)!;

    note.state = note.kind === 'hold' ? 'held' : 'hit';
    note.el.classList.add('is-hit');
    combo += 1;
    score += grade.points + combo * 10;
    setScore();
    // The player plays the melody: a hit sounds the note, a miss leaves it out.
    if (note.kind === 'hold') sustains[lane] = sound.hold(note.pitch);
    else sound.hit(note.pitch, grade.name === 'perfect');
    flash(lane, grade.name);
    log(
      laneText(lane),
      `${note.kind === 'hold' ? 'hold' : 'tap'} · ${grade.name}`,
      offset(now - note.at),
    );
    return note;
  }

  function finishHold(note: Note, now: number): void {
    const end = note.at + note.hold;

    sustains[note.lane]?.();
    if (now >= end - WINDOW) {
      note.state = 'hit';
      score += 200;
      setScore();
      flash(note.lane, 'perfect', 'held');
      log(laneText(note.lane), `up · held ${Math.round(now - note.at)} ms`, offset(now - end));
    } else {
      miss(note, 'miss · let go early');
    }
  }

  /**
   * Lanes are played from the held keys, not from shortcut handlers: a shortcut matches the exact
   * set of keys held, so with F held, J alone would not match and F would end. The games guide reads
   * held keys the same way. The keymap below still owns which key each lane uses.
   */
  const laneDown = [false, false, false, false];

  function laneKeys(index: number): string[] {
    const keys = keymap.keys(LANES[index]!)[0];

    return keys ? shortcutter.resolve(keys) : [];
  }

  function onPressed(pressed: string[]): void {
    LANES.forEach((_id, index) => {
      const keys = laneKeys(index);
      const down = keys.length > 0 && keys.every((key) => pressed.includes(key));

      dialog.querySelector(`[data-lane-key="${index}"]`)?.classList.toggle('is-down', down);
      targets[index]?.classList.toggle('is-pressed', down);
      if (down === laneDown[index]) return;
      laneDown[index] = down;
      if (recording || pausedAt) return;

      if (down) {
        hit(index);
      } else {
        // Released, or every key let go because the window lost focus: a held note never sticks.
        const held = notes.find((n) => n.lane === index && n.state === 'held');

        if (held) finishHold(held, performance.now());
      }
    });
  }

  /* ---------- The lane keys: a keymap, so they can be changed ---------- */

  const inGame = { context: 'game', preventDefault: true } as const;
  const lane = (keys: string, index: number) => ({
    keys,
    description: `Lane ${index + 1}`,
    // Registered so remap() and conflicts() see the lane keys, and the browser's action is
    // prevented; the lanes themselves are played in onPressed().
    run: () => {},
    ...inGame,
  });
  const keymap = createKeymap(
    shortcutter,
    { lane1: lane('D', 0), lane2: lane('F', 1), lane3: lane('J', 2), lane4: lane('K', 3) },
    // The keys chosen on an earlier visit.
    { context: 'game', overrides: saved.overrides ?? {} },
  );

  /** Saves the changed keys and the sound setting; with neither changed, removes the entry. */
  function save(): void {
    const overrides = keymap.overrides();

    try {
      if (Object.keys(overrides).length || sound.muted) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ overrides, muted: sound.muted }));
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // Storage blocked: the settings last until the page is left.
    }
  }

  function renderSound(): void {
    soundButton.setAttribute('aria-pressed', String(!sound.muted));
    soundButton.querySelector('[data-sound-label]')!.textContent = sound.muted
      ? 'Sound off'
      : 'Sound on';
  }

  function toggleSound(): void {
    sound.muted = !sound.muted;
    sound.silence();
    renderSound();
    save();
  }

  shortcutter.listen('Escape', () => close(), { ...inGame, description: 'Quit the game' });
  shortcutter.listen('M', toggleSound, { ...inGame, description: 'Sound on or off' });
  shortcutter.listen('Space', togglePlay, { ...inGame, description: 'Start or pause' });
  soundButton.addEventListener('click', toggleSound);
  renderSound();

  function renderKeys(): void {
    LANES.forEach((id, index) => {
      const keys = keymap.keys(id)[0] ?? '';
      const caps = keys ? keycaps(keys) : document.createTextNode('–');

      dialog.querySelector(`[data-lane-key="${index}"]`)!.replaceChildren(caps.cloneNode(true));
      rebindButtons[index]!.querySelector('[data-rebind-keys]')!.replaceChildren(caps);
    });
    notes.filter((note) => note.state === 'falling').forEach(noteLabel);
    rebindCode.textContent = `keymap.overrides() → ${JSON.stringify(keymap.overrides())}`;
  }

  async function rebind(index: number): Promise<void> {
    const id: Lane = LANES[index]!;
    const button = rebindButtons[index]!;
    const keysEl = button.querySelector<HTMLElement>('[data-rebind-keys]')!;

    recording?.abort();
    recording = new AbortController();
    pause();
    rebindButtons.forEach((other) => other.classList.toggle('is-recording', other === button));
    keysEl.textContent = 'press…';
    rebindMsg.textContent = `Press the new key for lane ${index + 1}. Esc keeps the old one.`;

    const shortcut = await recordShortcut(shortcutter, {
      signal: recording.signal,
      onKeys: (keys) => keysEl.replaceChildren(keys.length ? keycaps(keys) : 'press…'),
    });

    button.classList.remove('is-recording');
    button.blur(); // so Space or Enter, if bound to a lane, does not click it again
    recording = undefined;

    if (shortcut) {
      const reserved = keymap.reserved(shortcut);

      if (reserved) {
        rebindMsg.textContent = `${shortcutText(shortcut)} is kept by the browser: ${reserved.toLowerCase()}.`;
      } else {
        try {
          keymap.remap(id, shortcut);
          save();
          rebindMsg.textContent = `Lane ${index + 1} is now ${shortcutText(shortcut)}. Saved for your next visit.`;
        } catch (error) {
          if (!(error instanceof KeymapConflictError)) throw error;
          const [taken] = error.conflicts;

          rebindMsg.textContent = `${shortcutText(shortcut)} is taken: ${taken?.description ?? taken?.shortcut}. Pick another key.`;
        }
      }
    } else {
      rebindMsg.textContent = 'Kept the old key.';
    }
    renderKeys();
    if (running) resume();
  }

  rebindButtons.forEach((button, index) =>
    button.addEventListener('click', () => void rebind(index)),
  );
  $('[data-rebind-reset]').addEventListener('click', () => {
    keymap.reset();
    save();
    rebindMsg.textContent = 'Back to the defaults: D F J K.';
    renderKeys();
  });

  // Escape while recording cancels the recording, not the dialog.
  dialog.addEventListener('cancel', (event) => {
    if (recording) event.preventDefault();
  });

  /* ---------- Open and close ---------- */

  function open(): void {
    if (dialog.open) return;
    before = shortcutter.contexts.active();
    pausedEl.replaceChildren(
      ...shortcutter
        .shortcuts()
        .filter((info) => before.includes(info.context) && info.description)
        .map((info) => keycaps(info.keys)),
    );
    notes.forEach((note) => note.el.remove());
    notes = [];
    logEl.replaceChildren();
    bass = [];
    score = 0;
    combo = 0;
    playing = false;
    running = false;
    setScore();
    renderKeys();
    rebindMsg.textContent = Object.keys(keymap.overrides()).length
      ? 'Your keys from your last visit. Reset brings back D F J K.'
      : 'Defaults: D F J K. A keymap checks every new key.';
    stateEl.textContent = 'Press Space to start';
    startEl.hidden = false;
    dialog.showModal();
    // Focus the field, not the first button: Space starts the game instead of pressing a button.
    field.focus({ preventScroll: true });
    // Only the game's shortcuts run now: C, T, ⌘K and the rest are paused, not removed.
    shortcutter.contexts.activate('game');
    laneDown.fill(false);
    unsubscribe = shortcutter.subscribe(onPressed);
    // Waiting for Space: the clock starts paused, so the first notes fall from the top.
    nextLoop = performance.now() + TRAVEL + BEAT;
    pausedAt = performance.now();
  }

  function close(): void {
    if (dialog.open) dialog.close();
  }

  dialog.addEventListener('close', () => {
    recording?.abort();
    sound.silence();
    cancelAnimationFrame(frame);
    unsubscribe();
    shortcutter.contexts.activate(...before);
    dialog.dispatchEvent(new Event('game-closed'));
  });
  $('[data-game-quit]').addEventListener('click', close);

  return { open, close };
}
