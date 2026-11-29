// Key Rush: the hero's game. Everything it reads from the keyboard goes through shortcutter: its own
// `game` context pauses the page's shortcuts, phases time the held note, and Shift+J is a shortcut
// of its own next to J.
import type { ShortcutHandler, Shortcutter } from 'shortcutter';
import { keycap, keycaps, labelsOf } from './keycaps';

/** Milliseconds a note falls before it reaches the line, and how far off a hit may be. */
const TRAVEL = 1800;
const WINDOW = 140;
const BEAT = 480;

type Kind = 'tap' | 'hold' | 'chord';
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

/** One bar of eight beats, repeated: [beat, lane, kind, beats held]. */
const BAR: [number, number, Kind, number?][] = [
  [0, 0, 'tap'],
  [1, 2, 'tap'],
  [2, 1, 'hold', 2],
  [2, 3, 'tap'],
  [4, 2, 'chord'],
  [5, 0, 'tap'],
  [6, 3, 'tap'],
  [7, 2, 'tap'],
];
const LANE_KEYS = ['D', 'F', 'J', 'K'];

export type Game = { open: () => void; close: () => void };

export function createGame(shortcutter: Shortcutter, dialog: HTMLDialogElement): Game {
  const $ = <T extends Element>(selector: string) => dialog.querySelector<T>(selector)!;
  const lanes = [...dialog.querySelectorAll<HTMLElement>('[data-lane]')];
  const scoreEl = $<HTMLElement>('[data-game-score]');
  const comboEl = $<HTMLElement>('[data-game-combo]');
  const heldEl = $<HTMLElement>('[data-game-held]');
  const pausedEl = $<HTMLElement>('[data-game-paused]');
  const logEl = $<HTMLOListElement>('[data-game-log]');
  const startEl = $<HTMLElement>('[data-game-start]');
  const field = $<HTMLElement>('[data-game-field]');

  let notes: Note[] = [];
  let before: string[] = [];
  let frame = 0;
  let nextBar = 0;
  let score = 0;
  let combo = 0;
  let repeats = 0;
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
    while (logEl.children.length > 9) logEl.lastElementChild!.remove();
  }

  const offset = (ms: number) =>
    `${ms > 0 ? '+' : ms < 0 ? '−' : '±'}${Math.abs(Math.round(ms))} ms`;

  function spawnBar(start: number): void {
    for (const [beat, lane, kind, beats = 0] of BAR) {
      const el = document.createElement('span');
      const hold = beats * BEAT;

      el.className = `note note-${kind}`;
      if (kind === 'chord')
        el.append(...labelsOf('Shift+J').map((label) => keycap(label, 'note-cap')));
      else el.textContent = kind === 'hold' ? `${LANE_KEYS[lane]} · hold` : LANE_KEYS[lane]!;
      lanes[lane]!.append(el);
      notes.push({ lane, kind, at: start + beat * BEAT, hold, el, state: 'falling' });
    }
  }

  function tick(now: number): void {
    const line = field.clientHeight - 72;
    const speed = line / TRAVEL;

    if (now + TRAVEL > nextBar - BEAT) {
      spawnBar(nextBar);
      nextBar += BAR.length * BEAT;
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

  function miss(note: Note, what: string): void {
    note.state = 'missed';
    note.el.classList.add('is-missed');
    combo = 0;
    setScore();
    if (playing) log(LANE_KEYS[note.lane]!, what);
  }

  function hit(lane: number, kind: Kind, keys: string): Note | undefined {
    playing = true;
    const now = performance.now();
    const note = notes
      .filter((n) => n.lane === lane && n.state === 'falling' && Math.abs(n.at - now) <= WINDOW)
      .sort((a, b) => Math.abs(a.at - now) - Math.abs(b.at - now))[0];

    if (!note || note.kind !== kind) {
      combo = 0;
      setScore();
      log(
        keys,
        note ? `miss · needs ${note.kind === 'chord' ? 'Shift+J' : 'J alone'}` : 'miss · no note',
      );
      return undefined;
    }
    note.state = kind === 'hold' ? 'held' : 'hit';
    note.el.classList.add('is-hit');
    combo += 1;
    score += 100 + combo * 10;
    setScore();
    log(
      keys,
      kind === 'chord' ? 'combination' : kind === 'hold' ? 'down · hold start' : 'down · tap',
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
      log('F', `up · held ${Math.round(now - note.at)} ms`, offset(now - end));
    } else {
      miss(note, 'miss · let go early');
    }
  }

  const tap =
    (lane: number, kind: Kind, keys: string): ShortcutHandler =>
    () =>
      void hit(lane, kind, keys);

  // The game's keys, only while the `game` context is active.
  const inGame = { context: 'game', preventDefault: true } as const;

  shortcutter.listen('D', tap(0, 'tap', 'D'), { ...inGame, description: 'Hit lane 1' });
  shortcutter.listen('J', tap(2, 'tap', 'J'), { ...inGame, description: 'Hit lane 3' });
  shortcutter.listen('Shift+J', tap(2, 'chord', 'Shift+J'), {
    ...inGame,
    description: 'Hit a ⇧J note',
  });
  shortcutter.listen('K', tap(3, 'tap', 'K'), { ...inGame, description: 'Hit lane 4' });
  shortcutter.listen(
    'F',
    (_event, { phase }) => {
      if (phase === 'down') {
        repeats = 0;
        // A tap on a tap note, or the start of a hold note.
        const note = notes.find(
          (n) =>
            n.lane === 1 && n.state === 'falling' && Math.abs(n.at - performance.now()) <= WINDOW,
        );

        hit(1, note?.kind === 'hold' ? 'hold' : 'tap', 'F');
      } else if (phase === 'press') {
        repeats += 1;
      } else {
        const held = notes.find((n) => n.lane === 1 && n.state === 'held');

        if (repeats) log('F', `repeat ×${repeats}`, '–');
        // `up` also comes when the window loses focus, so a held note never sticks.
        if (held) finishHold(held, performance.now());
      }
    },
    { ...inGame, phases: ['down', 'press', 'up'], description: 'Hit or hold lane 2' },
  );
  shortcutter.listen('Escape', () => close(), { ...inGame, description: 'Quit the game' });

  function renderHeld(pressed: string[]): void {
    heldEl.replaceChildren(...(pressed.length ? [keycaps(pressed)] : []));
    lanes.forEach((_lane, index) => {
      dialog
        .querySelector(`[data-lane-key="${index}"]`)
        ?.classList.toggle('is-down', pressed.includes(LANE_KEYS[index]!.toLowerCase()));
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
    setScore();
    startEl.hidden = false;
    playing = false;
    dialog.showModal();
    // Only the game's shortcuts run now: C, T, ⌘K and the rest are paused, not removed.
    shortcutter.contexts.activate('game');
    unsubscribe = shortcutter.subscribe(renderHeld);
    renderHeld(shortcutter.pressed());
    nextBar = performance.now() + TRAVEL + 600;
    frame = requestAnimationFrame(tick);
    setTimeout(() => (startEl.hidden = true), 2400);
  }

  function close(): void {
    if (dialog.open) dialog.close();
  }

  dialog.addEventListener('close', () => {
    cancelAnimationFrame(frame);
    unsubscribe();
    shortcutter.contexts.activate(...before);
    dialog.dispatchEvent(new Event('game-closed'));
  });
  $('[data-game-quit]').addEventListener('click', close);

  return { open, close };
}
