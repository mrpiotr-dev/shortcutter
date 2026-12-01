// The Game example page: a demo match plays on the page; Play moves the game into a modal dialog,
// where it has the keyboard to itself (the page cannot scroll, the site's keys wait) until Quit.
// Around Kickabout (kickabout.ts): the score bar, the overlay, the held keys and the controls.
import type { ShortcutInfo } from 'shortcutter';
import { keycaps } from '../keycaps';
import { addHelpGroup, setBaseContexts } from '../site';
import { createKickabout, type HudState } from './kickabout';

const $ = <T extends Element>(selector: string) => document.querySelector<T>(selector)!;

const stage = $<HTMLElement>('[data-stage]');
const dialog = $<HTMLDialogElement>('[data-kick-dialog]');
const slot = $<HTMLElement>('[data-slot]');
const block = $<HTMLElement>('[data-kick]');
const game = createKickabout(stage, $<HTMLCanvasElement>('[data-pitch]'), {
  onPlay: openGame,
  onQuit: closeGame,
});
const overlay = $<HTMLElement>('[data-overlay]');
const overlayTitle = $<HTMLElement>('[data-overlay-title]');
const overlayText = $<HTMLElement>('[data-overlay-text]');
const playButton = $<HTMLButtonElement>('[data-play]');

const TEAMS = ['Red', 'Blue'] as const;
const clockText = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** A line of text with keycaps in it: `['Press ', ['Space'], ' to play']`. */
function say(el: HTMLElement, parts: (string | string[])[]): void {
  el.replaceChildren(...parts.map((part) => (typeof part === 'string' ? part : keycaps(part))));
}

function render(state: HudState): void {
  const [red, blue] = state.score;

  $('[data-score="0"]').textContent = String(red);
  $('[data-score="1"]').textContent = String(blue);
  $('[data-clock]').textContent =
    state.mode === 'demo'
      ? 'Demo'
      : state.mode === 'full-time'
        ? 'Full time'
        : clockText(state.clock);

  overlay.dataset.mode = state.mode;
  playButton.hidden = state.mode === 'goal' || state.mode === 'kickoff' || state.mode === 'match';

  switch (state.mode) {
    case 'demo':
      overlayTitle.textContent = 'Demo match';
      overlayText.textContent = 'Watch, or play the computer';
      playButton.textContent = 'Play';
      break;
    case 'paused':
      overlayTitle.textContent = 'Paused';
      say(overlayText, [['Space'], ' or ', ['P'], ' to play on, ', ['Escape'], ' to quit']);
      playButton.textContent = 'Play on';
      break;
    case 'match':
      overlayTitle.textContent = 'Keys';
      say(overlayText, [
        ['J'],
        ' pass · ',
        ['K'],
        ' shoot · ',
        ['P'],
        ' pause · ',
        ['Escape'],
        ' quit',
      ]);
      break;
    case 'kickoff':
      overlayTitle.textContent = 'Kick off';
      say(overlayText, ['Run or pass (', ['J'], ') to start; ', ['K'], ' shoots']);
      break;
    case 'goal':
      overlayTitle.textContent = `Goal: ${TEAMS[state.scorer ?? 0]}`;
      overlayText.textContent = `${red} : ${blue}`;
      break;
    case 'full-time':
      overlayTitle.textContent =
        red > blue ? 'You win' : red < blue ? 'The computer wins' : 'A draw';
      say(overlayText, [`${red} : ${blue}. Press `, ['Space'], ' to play again']);
      playButton.textContent = 'Play again';
      break;
  }
}

game.onHud(render);

/* ---------- The dialog: the game's own space ---------- */

function openGame(): void {
  if (dialog.open) return;
  // Keep the page's layout while the block is away.
  slot.style.minHeight = `${slot.offsetHeight}px`;
  dialog.append(block);
  dialog.showModal();
  // While the dialog is open, the site's own keys (T, G then D, ?) wait: every key is the game's.
  setBaseContexts(() => []);
  stage.focus({ preventScroll: true });
  game.start();
}

function closeGame(): void {
  if (dialog.open) dialog.close();
}

// Escape, Quit or the browser closing it: the block goes back to the page and the demo plays on.
dialog.addEventListener('close', () => {
  slot.append(block);
  slot.style.minHeight = '';
  setBaseContexts(() => ['default']);
  game.toDemo();
});

$('[data-quit]').addEventListener('click', closeGame);

playButton.addEventListener('click', () => {
  if (!dialog.open) return openGame();
  stage.focus({ preventScroll: true });
  if (overlay.dataset.mode === 'paused') game.resume();
  else game.start();
});

// The demo on the page: a click anywhere on the pitch plays.
stage.addEventListener('click', () => {
  if (!dialog.open) openGame();
});

/* ---------- Held keys and the controls of the active context ---------- */

const held = $<HTMLElement>('[data-held]');

game.keys.subscribe((pressed) => {
  if (pressed.length) held.replaceChildren(keycaps(pressed));
  else held.innerHTML = '<span class="muted">Nothing held</span>';
});

/** One row per description: Play is Space, Enter or an arrow. */
function rows(list: ShortcutInfo[]): [string[][], string][] {
  const byDescription = new Map<string, string[][]>();

  for (const info of list) {
    if (!info.description) continue;
    byDescription.set(info.description, [
      ...(byDescription.get(info.description) ?? []),
      info.keys,
    ]);
  }
  return [...byDescription].map(([description, keys]) => [keys, description]);
}

function renderControls(): void {
  const dl = $<HTMLElement>('[data-controls]');

  $('[data-context]').textContent = game.keys.contexts.active().join(', ') || 'none';
  dl.replaceChildren(
    ...rows(game.keys.shortcuts({ active: true })).flatMap(([keys, description]) => {
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');

      keys.forEach((k, i) => {
        if (i > 0) dt.append(' ');
        dt.append(keycaps(k));
      });
      dd.textContent = description;
      return [dt, dd];
    }),
  );
}

game.keys.watch(renderControls);
renderControls();

addHelpGroup('Kickabout (on the pitch)', () => game.keys.shortcuts({ active: true }));
