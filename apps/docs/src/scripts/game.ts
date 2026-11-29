// Key Rush: the hero's game. Everything it reads from the keyboard goes through shortcutter: its own
// `game` context pauses the page's shortcuts, phases time the held note, and the lane keys are a
// keymap, so players replace the defaults with keys they record, and conflicts are caught.
import type { ShortcutHandler, Shortcutter } from 'shortcutter';
import { createKeymap, KeymapConflictError } from 'shortcutter/keymap';
import { recordShortcut } from 'shortcutter/record';
import { keycap, keycaps, labelsOf, shortcutText } from './keycaps';

/** Milliseconds a note falls before it reaches the line, how far off a hit may be, and one beat. */
const TRAVEL = 2600;
const WINDOW = 160;
const BEAT = 640;

type Kind = 'tap' | 'hold';
type Note = {
  lane: number;
  kind: Kind;
  /** When the note reaches the line, in `performance.now()` time. */
  at: number;
  /** Hold notes: how long to hold, in milliseconds. */
  hold: number;
  el: HTMLElement;
  state: 'falling' | 'held' | 'hit' | 'missed';
};

/** One bar of eight beats, repeated: [beat, lane, kind, beats held]. Lane 2 has the held note. */
const BAR: [number, number, Kind, number?][] = [
  [0, 0, 'tap'],
  [1, 2, 'tap'],
  [2, 1, 'hold', 2],
  [3, 3, 'tap'],
  [5, 0, 'tap'],
  [6, 2, 'tap'],
  [7, 3, 'tap'],
];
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
  const rebindButtons = [...dialog.querySelectorAll<HTMLButtonElement>('[data-rebind]')];
  const rebindMsg = $<HTMLElement>('[data-rebind-msg]');
  const rebindCode = $<HTMLElement>('[data-rebind-code]');

  let notes: Note[] = [];
  let before: string[] = [];
  let frame = 0;
  let nextBar = 0;
  let pausedAt = 0;
  let score = 0;
  let combo = 0;
  let repeats = 0;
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

  function spawnBar(start: number): void {
    for (const [beat, lane, kind, beats = 0] of BAR) {
      const el = document.createElement('span');
      const note: Note = {
        lane,
        kind,
        at: start + beat * BEAT,
        hold: beats * BEAT,
        el,
        state: 'falling',
      };

      el.className = `note note-${kind}`;
      noteLabel(note);
      lanes[lane]!.append(el);
      notes.push(note);
    }
  }

  function tick(now: number): void {
    const line = field.clientHeight - 72;
    const speed = line / TRAVEL;

    if (now + TRAVEL > nextBar - BEAT) {
      spawnBar(nextBar);
      nextBar += 8 * BEAT;
    }

    for (const note of notes) {
      if (note.state === 'falling' && now > note.at + WINDOW) miss(note, 'miss · too late');
      if (note.state === 'held' && now > note.at + note.hold + WINDOW) finishHold(note, now);

      const height = Math.max(28, note.hold * speed);
      const bottom = (note.at - now) * speed; // distance of the note's start above the line

      note.el.style.height = `${height}px`;
      note.el.style.transform = `translateY(${line - bottom - height}px)`;
    }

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
  }

  function resume(): void {
    if (!pausedAt || !dialog.open) return;
    const paused = performance.now() - pausedAt;

    notes.forEach((note) => (note.at += paused));
    nextBar += paused;
    pausedAt = 0;
    frame = requestAnimationFrame(tick);
  }

  /* ---------- Hits ---------- */

  const laneText = (lane: number) => shortcutText(keymap.keys(LANES[lane]!)[0] ?? '');

  function miss(note: Note, what: string): void {
    note.state = 'missed';
    note.el.classList.add('is-missed');
    combo = 0;
    setScore();
    if (playing) log(laneText(note.lane), what);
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
      log(laneText(lane), 'miss · no note');
      return undefined;
    }
    note.state = note.kind === 'hold' ? 'held' : 'hit';
    note.el.classList.add('is-hit');
    combo += 1;
    score += 100 + combo * 10;
    setScore();
    log(
      laneText(lane),
      note.kind === 'hold' ? 'down · hold start' : 'down · tap',
      offset(now - note.at),
    );
    return note;
  }

  function finishHold(note: Note, now: number): void {
    const end = note.at + note.hold;

    if (now >= end - WINDOW) {
      note.state = 'hit';
      score += 200;
      setScore();
      log(laneText(note.lane), `up · held ${Math.round(now - note.at)} ms`, offset(now - end));
    } else {
      miss(note, 'miss · let go early');
    }
  }

  const tap =
    (lane: number): ShortcutHandler =>
    () =>
      void hit(lane);

  /** Lane 2 also holds: `down` starts it, `press` is the key repeat, `up` ends it. */
  const holdLane: ShortcutHandler = (_event, { phase }) => {
    if (phase === 'down') {
      repeats = 0;
      hit(1);
    } else if (phase === 'press') {
      repeats += 1;
    } else {
      const held = notes.find((n) => n.lane === 1 && n.state === 'held');

      if (repeats) log(laneText(1), `repeat ×${repeats}`, '–');
      // `up` also comes when the window loses focus, so a held note never sticks.
      if (held) finishHold(held, performance.now());
    }
  };

  /* ---------- The lane keys: a keymap, so they can be changed ---------- */

  const inGame = { context: 'game', preventDefault: true } as const;
  const keymap = createKeymap(
    shortcutter,
    {
      lane1: { keys: 'D', description: 'Lane 1', run: tap(0), ...inGame },
      lane2: {
        keys: 'F',
        description: 'Lane 2, tap or hold',
        run: holdLane,
        phases: ['down', 'press', 'up'],
        ...inGame,
      },
      lane3: { keys: 'J', description: 'Lane 3', run: tap(2), ...inGame },
      lane4: { keys: 'K', description: 'Lane 4', run: tap(3), ...inGame },
    },
    { context: 'game' },
  );

  shortcutter.listen('Escape', () => close(), { ...inGame, description: 'Quit the game' });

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
          rebindMsg.textContent = `Lane ${index + 1} is now ${shortcutText(shortcut)}.`;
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
    resume();
  }

  rebindButtons.forEach((button, index) =>
    button.addEventListener('click', () => void rebind(index)),
  );
  $('[data-rebind-reset]').addEventListener('click', () => {
    keymap.reset();
    rebindMsg.textContent = 'Back to the defaults: D F J K.';
    renderKeys();
  });

  // Escape while recording cancels the recording, not the dialog.
  dialog.addEventListener('cancel', (event) => {
    if (recording) event.preventDefault();
  });

  /* ---------- Open and close ---------- */

  function renderHeld(pressed: string[]): void {
    LANES.forEach((id, index) => {
      const keys = keymap.keys(id)[0];
      const down = !!keys && shortcutter.resolve(keys).every((key) => pressed.includes(key));

      dialog.querySelector(`[data-lane-key="${index}"]`)?.classList.toggle('is-down', down);
    });
  }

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
    score = 0;
    combo = 0;
    pausedAt = 0;
    playing = false;
    setScore();
    renderKeys();
    startEl.hidden = false;
    dialog.showModal();
    // Only the game's shortcuts run now: C, T, ⌘K and the rest are paused, not removed.
    shortcutter.contexts.activate('game');
    unsubscribe = shortcutter.subscribe(renderHeld);
    nextBar = performance.now() + TRAVEL + 1200;
    frame = requestAnimationFrame(tick);
    setTimeout(() => (startEl.hidden = true), 3200);
  }

  function close(): void {
    if (dialog.open) dialog.close();
  }

  dialog.addEventListener('close', () => {
    recording?.abort();
    cancelAnimationFrame(frame);
    unsubscribe();
    shortcutter.contexts.activate(...before);
    dialog.dispatchEvent(new Event('game-closed'));
  });
  $('[data-game-quit]').addEventListener('click', close);

  return { open, close };
}
