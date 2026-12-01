// The Design tool example page: Board (board.ts) inside the example shell (example-shell.ts). An
// autopilot builds a poster on the page; Open moves the editor into the dialog. Here: the toolbar
// and the strip under the editor.
import { createBoard, type BoardState } from './board';
import { $, createExampleShell, say } from './example-shell';

const shell = createExampleShell({
  onOpen: () => {
    previewing = false;
    board.startEditing();
  },
  onClose: () => startPreview(),
});
const { stage, strip } = shell;

let previewing = true;
const board = createBoard(stage, { onOpen: shell.open, onQuit: shell.close });

/* ---------- Toolbar: the same commands as the keys ---------- */

for (const button of document.querySelectorAll<HTMLButtonElement>('[data-tool]')) {
  button.addEventListener('click', (event) => {
    event.stopPropagation();
    if (!shell.isOpen()) return shell.open();
    board.setTool(button.dataset.tool as never);
    stage.focus({ preventScroll: true });
  });
}
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-fill]')) {
  button.addEventListener('click', (event) => {
    event.stopPropagation();
    if (!shell.isOpen()) return shell.open();
    board.setFill(Number(button.dataset.fill));
    stage.focus({ preventScroll: true });
  });
}
$('[data-undo]').addEventListener('click', () => (shell.isOpen() ? board.undo() : shell.open()));
$('[data-redo]').addEventListener('click', () => (shell.isOpen() ? board.redo() : shell.open()));
// The toolbar keeps the focus on the editor, so the keys go on working.
for (const button of document.querySelectorAll<HTMLButtonElement>('.board-tool, .board-fill')) {
  button.addEventListener('mousedown', (event) => event.preventDefault());
}
// Platform labels for the undo and redo hints: ⌘Z on a Mac, Ctrl+Z elsewhere (shortcutter/format).
for (const hint of document.querySelectorAll<HTMLElement>('[data-hint-shortcut]')) {
  hint.textContent = board.label(hint.dataset.hintShortcut!);
}

/** What each tool does, for the strip. */
const HELP: Record<BoardState['tool'], (string | string[])[]> = {
  select: [
    'Click a shape, ',
    ['Shift'],
    ' click for more; ',
    ['ArrowRight'],
    ' nudges, ',
    ['ControlOrMeta+D'],
    ' duplicates',
  ],
  rect: ['Drag to draw, hold ', ['Shift'], ' for a square, or press ', ['Enter']],
  ellipse: ['Drag to draw, hold ', ['Shift'], ' for a circle, or press ', ['Enter']],
  triangle: [
    'Drag to draw, or press ',
    ['Enter'],
    '; ',
    ['Digit1'],
    '–',
    ['Digit4'],
    ' pick the colour',
  ],
  text: ['Drag or press ', ['Enter'], ', then type: the tool letters just type'],
  hand: ['Drag to pan; or hold ', ['Space'], ' with any tool'],
};

function render(state: BoardState): void {
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-tool]')) {
    button.setAttribute(
      'aria-pressed',
      String(button.dataset.tool === (state.panning ? 'hand' : state.tool)),
    );
  }
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-fill]')) {
    button.setAttribute(
      'aria-pressed',
      String(['red', 'cobalt', 'yellow', 'ink'][Number(button.dataset.fill)] === state.fill),
    );
  }
  ($('[data-undo]') as HTMLButtonElement).disabled = shell.isOpen() && !state.canUndo;
  ($('[data-redo]') as HTMLButtonElement).disabled = shell.isOpen() && !state.canRedo;
  stage.closest('.ex')?.classList.toggle('show-hints', state.hints);

  if (previewing) return;
  strip.primary.hidden = true;
  strip.title.textContent = state.editing ? 'Typing' : state.last;
  say(
    strip.text,
    state.editing
      ? ['Type; ', ['Enter'], ' done, ', ['Escape'], ' cancel. V, R and T just type']
      : HELP[state.panning ? 'hand' : state.tool],
  );
}

board.onChange(render);

/* ---------- The preview: the autopilot's keys in the strip ---------- */

function startPreview(): void {
  previewing = true;
  strip.primary.hidden = false;
  strip.title.textContent = 'Autopilot';
  strip.text.textContent = 'Watch it build a poster, or take over';
  board.startPreview((keys, label) => {
    strip.title.replaceChildren(label);
    say(strip.text, [[keys], ' · Open the editor and try it']);
  });
}

startPreview();
shell.attach(board.keys, 'Board (in the editor)');
