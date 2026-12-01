// The Game example page: a demo climbs on the page; Play moves the game into a modal dialog,
// where it has the keyboard to itself (the page cannot scroll, the site's keys wait) until Quit.
// Around Ascent (ascent.ts): the score bar, the strip under the game, the held keys and the controls.
import type { ShortcutInfo } from 'shortcutter';
import { keycaps } from '../keycaps';
import { addHelpGroup, setBaseContexts } from '../site';
import { createAscent, type HudState } from './ascent';
import { createAscentSound } from './ascent-sound';

const $ = <T extends Element>(selector: string) => document.querySelector<T>(selector)!;

const stage = $<HTMLElement>('[data-stage]');
const dialog = $<HTMLDialogElement>('[data-dialog]');
const slot = $<HTMLElement>('[data-slot]');
const block = $<HTMLElement>('[data-block]');
// Sound effects on by default, music off; M and N (or the buttons) switch them for this visit.
// Nothing is stored. A pressed (filled) button is on.
const sound = createAscentSound();
const soundButton = $<HTMLButtonElement>('[data-sound]');
const musicButton = $<HTMLButtonElement>('[data-music]');

function toggleSound(): void {
  sound.muted = !sound.muted;
  soundButton.setAttribute('aria-pressed', String(!sound.muted));
  stage.focus({ preventScroll: true });
}

function toggleMusic(): void {
  sound.music.on = !sound.music.on;
  musicButton.setAttribute('aria-pressed', String(sound.music.on));
  followMusic();
  stage.focus({ preventScroll: true });
}

let mode: HudState['mode'] = 'demo';

/** The music plays only while a game is played: never in the demo, a pause or after the end. */
function followMusic(): void {
  if (sound.music.on && mode === 'playing' && dialog.open) sound.music.play();
  else sound.music.stop();
}

const game = createAscent(stage, $<HTMLCanvasElement>('[data-canvas]'), {
  onPlay: openGame,
  onQuit: closeGame,
  sound,
  onToggleSound: toggleSound,
  onToggleMusic: toggleMusic,
});

soundButton.addEventListener('click', toggleSound);
musicButton.addEventListener('click', toggleMusic);
// Pressing them keeps the focus on the game, so a click does not pause a run.
for (const button of [soundButton, musicButton]) {
  button.addEventListener('mousedown', (event) => event.preventDefault());
}
const strip = $<HTMLElement>('[data-strip]');
const stripTitle = $<HTMLElement>('[data-strip-title]');
const stripText = $<HTMLElement>('[data-strip-text]');
const playButton = $<HTMLButtonElement>('[data-play]');

/** A line of text with keycaps in it: `['Press ', ['Space'], ' to play']`. */
function say(el: HTMLElement, parts: (string | string[])[]): void {
  el.replaceChildren(...parts.map((part) => (typeof part === 'string' ? part : keycaps(part))));
}

const STATUS: Record<HudState['mode'], string> = {
  demo: 'Demo',
  playing: '',
  paused: 'Paused',
  'game-over': 'Game over',
};

function render(state: HudState): void {
  mode = state.mode;
  sound.music.pace(state.pace);
  followMusic();
  $('[data-floor]').textContent = String(state.floor);
  $('[data-score]').textContent = String(state.score);
  $('[data-status]').textContent =
    state.mode === 'playing' && state.combo.jumps >= 2
      ? `Combo ×${state.combo.jumps}`
      : state.mode === 'playing'
        ? state.zone
        : STATUS[state.mode];

  strip.dataset.mode = state.mode;
  playButton.hidden = state.mode === 'playing';

  switch (state.mode) {
    case 'demo':
      stripTitle.textContent = 'Demo';
      stripText.textContent = 'Watch, or climb yourself';
      playButton.textContent = 'Play';
      break;
    case 'playing':
      stripTitle.textContent = 'Keys';
      // Esc is on the Quit button above, so the hint fits one line.
      say(stripText, [
        ['ArrowLeft'],
        ' ',
        ['ArrowRight'],
        ' run · ',
        ['Space'],
        ' jump · ',
        ['P'],
        ' pause',
      ]);
      break;
    case 'paused':
      stripTitle.textContent = 'Paused';
      say(stripText, [['Space'], ' or ', ['P'], ' to play on, ', ['Escape'], ' to quit']);
      playButton.textContent = 'Play on';
      break;
    case 'game-over':
      stripTitle.textContent = `Floor ${state.floor}`;
      say(stripText, [`Score ${state.score}. Press `, ['Space'], ' to climb again']);
      playButton.textContent = 'Climb again';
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

// Escape, Quit or the browser closing it: the block goes back to the page and the demo climbs on.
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
  if (strip.dataset.mode === 'paused') game.resume();
  else game.start();
});

// The demo on the page: a click anywhere on the game plays.
stage.addEventListener('click', () => {
  if (!dialog.open) openGame();
});

/* ---------- Held keys and the controls of the active context ---------- */

const held = $<HTMLElement>('[data-held]');

game.keys.subscribe((pressed) => {
  if (pressed.length) held.replaceChildren(keycaps(pressed));
  else held.innerHTML = '<span class="muted">Nothing held</span>';
});

/** One row per description: Play is Space or Enter. */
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

addHelpGroup('Ascent (in the game)', () => game.keys.shortcuts({ active: true }));
