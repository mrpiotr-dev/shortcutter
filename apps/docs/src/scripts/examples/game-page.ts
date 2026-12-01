// The Game example page: Ascent (ascent.ts) inside the example shell (example-shell.ts). A demo
// climbs on the page; Play moves the game into the dialog. Here: the score bar, the strip under
// the game, sound and music.
import { createAscent, type HudState } from './ascent';
import { createAscentSound } from './ascent-sound';
import { $, createExampleShell, say } from './example-shell';

const shell = createExampleShell({
  onOpen: () => game.start(),
  onClose: () => game.toDemo(),
  // Play on while paused, climb again after the end.
  onPrimary: () => (mode === 'paused' ? game.resume() : game.start()),
});
const { stage, strip } = shell;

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
  if (sound.music.on && mode === 'playing' && shell.isOpen()) sound.music.play();
  else sound.music.stop();
}

const game = createAscent(stage, $<HTMLCanvasElement>('[data-canvas]'), {
  onPlay: shell.open,
  onQuit: shell.close,
  sound,
  onToggleSound: toggleSound,
  onToggleMusic: toggleMusic,
});

soundButton.addEventListener('click', toggleSound);
musicButton.addEventListener('click', toggleMusic);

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

  strip.root.dataset.mode = state.mode;
  strip.primary.hidden = state.mode === 'playing';

  switch (state.mode) {
    case 'demo':
      strip.title.textContent = 'Demo';
      strip.text.textContent = 'Watch, or climb yourself';
      strip.primary.textContent = 'Play';
      break;
    case 'playing':
      strip.title.textContent = 'Keys';
      say(strip.text, [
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
      strip.title.textContent = 'Paused';
      say(strip.text, [['Space'], ' or ', ['P'], ' to play on, ', ['Escape'], ' to quit']);
      strip.primary.textContent = 'Play on';
      break;
    case 'game-over':
      strip.title.textContent = `Floor ${state.floor}`;
      say(strip.text, [`Score ${state.score}. Press `, ['Space'], ' to climb again']);
      strip.primary.textContent = 'Climb again';
      break;
  }
}

game.onHud(render);
shell.attach(game.keys, 'Ascent (in the game)');
