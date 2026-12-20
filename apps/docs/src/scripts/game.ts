// Key Rush: the hero's game. Everything it reads from the keyboard goes through shortcutter: its own
// `game` context pauses the page's shortcuts, phases time the held notes, and the lane keys are a
// keymap, so players replace the defaults with keys they record, conflicts are caught, and the
// changes are saved as `keymap.overrides()` (see the privacy page).
import type { Shortcutter } from 'shortcutter';
import { createKeymap, KeymapConflictError } from 'shortcutter/keymap';
import { recordShortcut } from 'shortcutter/record';
import { keycap, keycaps, labelsOf, shortcutText } from './keycaps';
import { clock, credit, frequency, TRACKS } from './music';
import { createSound } from './sound';

/** Milliseconds a note falls before it reaches the line, and one beat. */
const TRAVEL = 3600;
/** A note at least this long, in milliseconds, is held. */
const HOLD_FROM = 1000;
/** The height of a note and of the target box, in pixels. */
const NOTE = 28;
/** The height of the piano under the line, in pixels: `--piano` in landing.css. */
const PIANO = 144;
/** How far off a hit may be, in milliseconds, and what it is worth. */
const GRADES = [
  { within: 70, name: 'perfect', points: 300 },
  { within: 140, name: 'good', points: 200 },
  { within: 240, name: 'ok', points: 100 },
] as const;
const WINDOW = GRADES.at(-1)!.within;

/** Where the chosen keys and the sound setting are kept. Listed on the privacy page. */
const STORAGE_KEY = 'shortcutter:key-rush';

type Saved = { overrides?: Record<string, string[]>; muted?: boolean; track?: string };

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

/** The songs to pick from, the game, or the game held by Space. The dialog shows one at a time. */
type View = 'pick' | 'play' | 'paused';

export type Game = { open: () => void; close: () => void };

export function createGame(shortcutter: Shortcutter, dialog: HTMLDialogElement): Game {
  const $ = <T extends Element>(selector: string) => dialog.querySelector<T>(selector)!;
  const lanes = [...dialog.querySelectorAll<HTMLElement>('[data-lane]')];
  const scoreEl = $<HTMLElement>('[data-game-score]');
  const comboEl = $<HTMLElement>('[data-game-combo]');
  const pausedEl = $<HTMLElement>('[data-game-paused]');
  const logEl = $<HTMLOListElement>('[data-game-log]');
  const pickEl = $<HTMLElement>('[data-game-pick]');
  const pauseEl = $<HTMLElement>('[data-game-pause]');
  const sideEl = $<HTMLElement>('[data-game-side]');
  const settingsButton = $<HTMLButtonElement>('[data-game-settings]');
  const pieceEl = $<HTMLElement>('[data-game-piece]');
  const howKeysEl = $<HTMLElement>('[data-game-lane-keys]');
  const field = $<HTMLElement>('[data-game-field]');
  const targets = [...dialog.querySelectorAll<HTMLElement>('[data-target]')];
  const rebindButtons = [...dialog.querySelectorAll<HTMLButtonElement>('[data-rebind]')];
  const rebindMsg = $<HTMLElement>('[data-rebind-msg]');
  const rebindCode = $<HTMLElement>('[data-rebind-code]');
  const soundButton = $<HTMLButtonElement>('[data-game-sound]');
  const creditEl = $<HTMLElement>('[data-game-credit]');
  const trackButtons = [...dialog.querySelectorAll<HTMLButtonElement>('[data-track]')];
  const saved = load();
  const sound = createSound(saved.muted ?? false);
  /** The piece being played: the one picked on an earlier visit, or the first. */
  let piece = TRACKS.find((t) => t.id === saved.track) ?? TRACKS[0]!;

  let notes: Note[] = [];
  let before: string[] = [];
  let frame = 0;
  /** When the piece's first note reaches the line, and when the piece is over. */
  let songStart = 0;
  let songEnd = 0;
  let view: View = 'pick';
  /** Hits per grade, misses and the longest combo, for the results. */
  const stats = { perfect: 0, good: 0, ok: 0, miss: 0, best: 0 };
  /** The bass notes still to play. */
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

  /** The piece: a note per melody note, held for long ones, and the bass line. */
  function spawnPiece(start: number): void {
    const beatMs = piece.beatMs;

    for (const { beat, beats, pitch, lane } of piece.melody) {
      const kind: Kind = beats * beatMs >= HOLD_FROM ? 'hold' : 'tap';
      const el = document.createElement('span');
      const note: Note = {
        lane,
        kind,
        pitch: frequency(pitch),
        at: start + beat * beatMs,
        // Held until shortly before the next note, so there is time to let go.
        hold: kind === 'hold' ? beats * beatMs - Math.min(beatMs / 2, 300) : 0,
        el,
        state: 'falling',
      };

      el.className = `note note-${kind}`;
      el.style.transform = 'translateY(-200%)'; // above the field until the first frame
      noteLabel(note);
      lanes[lane]!.append(el);
      notes.push(note);
    }
    for (const [beat, pitch] of piece.bass)
      bass.push({ at: start + beat * beatMs, pitch: frequency(pitch) });
  }

  function tick(now: number): void {
    const line = field.clientHeight - PIANO;
    const speed = line / TRAVEL;

    if (now >= songEnd) {
      finish();
      return;
    }
    timeEl.textContent = clock(songEnd - now);
    progressEl.style.width = `${Math.min(100, Math.max(0, ((now - songStart) / (songEnd - songStart)) * 100))}%`;
    // The bass plays by itself and keeps the time.
    while (bass[0] && bass[0].at <= now) sound.bass(bass.shift()!.pitch);

    for (const note of notes) {
      if (note.state === 'falling' && now > note.at + WINDOW) miss(note, 'miss · too late');
      if (note.state === 'held' && now > note.at + note.hold + WINDOW) finishHold(note, now);

      if (note.state === 'held') {
        // A held note burns down in its box: the head stays on the line, the tail shortens.
        const left = Math.max(0, note.at + note.hold - now) * speed;

        note.el.style.height = `${NOTE + left}px`;
        note.el.style.transform = `translateY(${line - NOTE - left}px)`;
        continue;
      }

      const height = Math.max(NOTE, note.hold * speed);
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
      target.classList.toggle(
        'is-burning',
        notes.some((n) => n.lane === lane && n.state === 'held'),
      );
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
    sound.prepare();
    const paused = performance.now() - pausedAt;

    notes.forEach((note) => (note.at += paused));
    bass.forEach((note) => (note.at += paused));
    songStart += paused;
    songEnd += paused;
    pausedAt = 0;
    frame = requestAnimationFrame(tick);
  }

  const stateEl = $<HTMLElement>('[data-game-state]');
  const resultEl = $<HTMLElement>('[data-game-result]');
  const timeEl = $<HTMLElement>('[data-game-time]');
  const progressEl = $<HTMLElement>('[data-game-progress]');

  function show(next: View): void {
    view = next;
    dialog.dataset.view = next;
    pickEl.hidden = next !== 'pick';
    pauseEl.hidden = next !== 'paused';
    // Whatever was clicked may be gone: the keys go on working from the field.
    field.focus({ preventScroll: true });
  }

  /** Plays the selected piece from the top. The notes take a few seconds to fall to the line. */
  function start(): void {
    resetChart();
    running = true;
    playing = true;
    pieceEl.textContent = piece.title;
    show('play');
    resume();
  }

  /** Space: plays the selected piece, pauses it, and goes on. */
  function togglePlay(): void {
    if (recording) return;
    if (view === 'pick') return start();
    running = !running;
    show(running ? 'play' : 'paused');
    if (running) resume();
    else pause();
  }

  /** Back to the songs, from a pause or after the end. */
  function showSongs(title = 'Pick a song'): void {
    running = false;
    pause();
    stateEl.textContent = title;
    resultEl.hidden = true;
    show('pick');
  }

  /** The end of the piece: the results, above the songs to play next. */
  function finish(): void {
    pause(); // ends a note still held, which counts

    const notesTotal = stats.perfect + stats.good + stats.ok + stats.miss;

    showSongs(`Finished · ${score.toLocaleString('en')} points`);
    timeEl.textContent = '0:00';
    resultEl.textContent = `Perfect ${stats.perfect} · Good ${stats.good} · Ok ${stats.ok} · Missed ${stats.miss} of ${notesTotal} · Best combo ${stats.best}`;
    resultEl.hidden = false;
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
    // A held note let go too early burns out; others stay visible as missed.
    note.el.classList.add(note.state === 'held' ? 'is-dropped' : 'is-missed');
    note.el.classList.remove('is-held');
    note.state = 'missed';
    stats.miss += 1;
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
    note.el.classList.add(note.kind === 'hold' ? 'is-held' : 'is-hit');
    combo += 1;
    stats[grade.name] += 1;
    stats.best = Math.max(stats.best, combo);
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
      note.el.classList.replace('is-held', 'is-hit');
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
      if (Object.keys(overrides).length || sound.muted || piece !== TRACKS[0]) {
        const data: Saved = { overrides, muted: sound.muted, track: piece.id };

        localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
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
    sound.prepare();
    renderSound();
    save();
  }

  shortcutter.listen('Escape', () => close(), { ...inGame, description: 'Quit the game' });
  shortcutter.listen('M', toggleSound, { ...inGame, description: 'Sound on or off' });
  soundButton.addEventListener('click', toggleSound);
  renderSound();

  function renderKeys(): void {
    LANES.forEach((id, index) => {
      const keys = keymap.keys(id)[0] ?? '';
      const caps = keys ? keycaps(keys) : document.createTextNode('–');

      dialog.querySelector(`[data-lane-key="${index}"]`)!.replaceChildren(caps.cloneNode(true));
      rebindButtons[index]!.querySelector('[data-rebind-keys]')!.replaceChildren(caps);
    });
    howKeysEl.replaceChildren(...LANES.flatMap((id) => keymap.keys(id).map((k) => keycaps(k))));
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

  /* ---------- Pieces ---------- */

  /** Starts the chart over, paused: the first notes fall from the top on start(). */
  function resetChart(): void {
    notes.forEach((note) => note.el.remove());
    notes = [];
    bass = [];
    score = 0;
    combo = 0;
    Object.assign(stats, { perfect: 0, good: 0, ok: 0, miss: 0, best: 0 });
    playing = false;
    setScore();
    logEl.replaceChildren();
    // The whole piece at once, waiting for start(): the clock starts paused.
    pausedAt = performance.now();
    songStart = pausedAt + TRAVEL + piece.beatMs;
    songEnd = songStart + (piece.length + 1) * piece.beatMs;
    spawnPiece(songStart);
    timeEl.textContent = clock(songEnd - songStart);
    progressEl.style.width = '0%';
  }

  function renderTrack(): void {
    trackButtons.forEach((button, index) =>
      button.setAttribute('aria-pressed', String(TRACKS[index] === piece)),
    );
    creditEl.textContent = credit(piece);
  }

  /** Selects a piece in the list. */
  function selectTrack(index: number): void {
    const next = TRACKS[index];

    if (!next || view !== 'pick' || recording) return;
    piece = next;
    renderTrack();
    save();
  }

  /** Selects a piece and plays it: a click, or its number. */
  function playTrack(index: number): void {
    if (!TRACKS[index] || view !== 'pick' || recording) return;
    selectTrack(index);
    start();
  }

  trackButtons.forEach((button, index) => button.addEventListener('click', () => playTrack(index)));
  // One wildcard shortcut for every number key; detail.shortcut says which one.
  shortcutter.listen('Digit*', (_event, { shortcut }) => playTrack(Number(shortcut) - 1), {
    ...inGame,
    description: `Play a song (1–${TRACKS.length})`,
  });

  /** The piece above or below the current one, wrapping around. */
  const step = (by: number) => () =>
    selectTrack((TRACKS.indexOf(piece) + by + TRACKS.length) % TRACKS.length);

  shortcutter.listen('ArrowUp', step(-1), { ...inGame, description: 'Previous song' });
  shortcutter.listen('ArrowDown', step(1), { ...inGame, description: 'Next song' });

  /**
   * Space and Enter belong to the game, except on a button reached with Tab: there they press it.
   * After a click the focus goes back to the field, so a clicked button does not keep them.
   */
  const orPressButton = (run: () => void) => () => {
    const focused = document.activeElement;

    if (focused instanceof HTMLButtonElement && dialog.contains(focused)) focused.click();
    else run();
  };

  shortcutter.listen('Space', orPressButton(togglePlay), {
    ...inGame,
    description: 'Play or pause',
  });
  // Enter plays the selected song; unlike Space, it never pauses one that is playing.
  shortcutter.listen(
    'Enter',
    orPressButton(() => {
      if (!running) togglePlay();
    }),
    { ...inGame, description: 'Play the selected song' },
  );
  dialog.addEventListener('click', (event) => {
    if (event.detail > 0 && (event.target as Element).closest('button'))
      field.focus({ preventScroll: true });
  });
  $('[data-game-resume]').addEventListener('click', togglePlay);
  $('[data-game-songs]').addEventListener('click', () => showSongs());

  /* ---------- Settings and details, behind the cog ---------- */

  function showSettings(on: boolean): void {
    sideEl.hidden = !on;
    dialog.classList.toggle('has-settings', on);
    settingsButton.setAttribute('aria-expanded', String(on));
  }

  settingsButton.addEventListener('click', () => {
    if (running) togglePlay(); // nobody changes keys while notes fall
    showSettings(sideEl.hidden !== false);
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
    running = false;
    resetChart();
    renderTrack();
    renderKeys();
    rebindMsg.textContent = Object.keys(keymap.overrides()).length
      ? 'Your keys from your last visit. Reset brings back D F J K.'
      : 'Defaults: D F J K. A keymap checks every new key.';
    showSettings(false);
    dialog.showModal();
    // Only the songs at first. The focus is on the field, not the first button: Space plays.
    showSongs();
    // Only the game's shortcuts run now: C, T, ⌘K and the rest are paused, not removed.
    shortcutter.contexts.activate('game');
    laneDown.fill(false);
    unsubscribe = shortcutter.subscribe(onPressed);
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
