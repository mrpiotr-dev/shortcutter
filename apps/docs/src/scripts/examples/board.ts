// Board: a small shape editor, the Design tool example (/examples/design-tool/).
//
// What shortcutter does here:
// - tools on single letters, matched by the printed letter (`match: 'key'`), so V is V on AZERTY;
// - one wildcard listener for the colours, `Digit*`, reading which digit from the detail;
// - hold Space to pan: `down` grabs, `up` lets go; Shift held while drawing (isPressed) for squares;
// - undo and redo that keep going while held: `phases: ['down', 'press']`;
// - typing in a text shape switches to a `text` context, and the input guard keeps the tool
//   letters typing instead of switching tools;
// - Alt held shows every key on the toolbar, labelled for the platform by shortcutter/format.

import { createShortcutter, type Shortcutter } from 'shortcutter';
import { formatShortcut } from 'shortcutter/format';
import { mac } from '../keycaps';

/* ---------- The document ---------- */

const W = 1600;
const H = 1000;

type Kind = 'rect' | 'ellipse' | 'triangle' | 'text';
type Fill = 'red' | 'cobalt' | 'yellow' | 'ink';
type Shape = {
  id: number;
  kind: Kind;
  x: number;
  y: number;
  w: number;
  h: number;
  fill: Fill;
  text?: string;
};
export type Tool = 'select' | 'rect' | 'ellipse' | 'triangle' | 'text' | 'hand';

const FILLS: Fill[] = ['red', 'cobalt', 'yellow', 'ink'];
export const TOOLS: { tool: Tool; key: string; name: string }[] = [
  { tool: 'select', key: 'V', name: 'Select' },
  { tool: 'rect', key: 'R', name: 'Rectangle' },
  { tool: 'ellipse', key: 'O', name: 'Ellipse' },
  { tool: 'triangle', key: 'Y', name: 'Triangle' },
  { tool: 'text', key: 'T', name: 'Text' },
  { tool: 'hand', key: 'H', name: 'Hand' },
];

/** A composition to start from: a nod to the Bauhaus posters. */
function starter(): Shape[] {
  return [
    { id: 1, kind: 'rect', x: 180, y: 160, w: 420, h: 420, fill: 'cobalt' },
    { id: 2, kind: 'ellipse', x: 520, y: 380, w: 360, h: 360, fill: 'red' },
    { id: 3, kind: 'triangle', x: 960, y: 220, w: 420, h: 360, fill: 'yellow' },
    { id: 4, kind: 'rect', x: 180, y: 760, w: 1240, h: 40, fill: 'ink' },
    { id: 5, kind: 'text', x: 960, y: 640, w: 440, h: 90, fill: 'ink', text: 'Board' },
  ];
}

export type BoardState = {
  tool: Tool;
  fill: Fill;
  selected: number;
  canUndo: boolean;
  canRedo: boolean;
  panning: boolean;
  editing: boolean;
  hints: boolean;
  /** The last action, for the strip: "Rectangle", "Undo", "Nudge ×10". */
  last: string;
};

export type BoardOptions = {
  /** Space or Enter on the preview: the page opens the dialog. */
  onOpen: () => void;
  onQuit: () => void;
};

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export function createBoard(stage: HTMLElement, options: BoardOptions) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const input = document.createElement('input');
  const listeners = new Set<(state: BoardState) => void>();

  svg.classList.add('board-svg');
  input.className = 'board-input';
  input.hidden = true;
  input.setAttribute('aria-label', 'Text');
  stage.append(svg, input);

  let shapes = starter();
  let nextId = 6;
  let selected = new Set<number>();
  let tool: Tool = 'select';
  let fill: Fill = 'red';
  let view = { x: 0, y: 0, zoom: 1 };
  let undoStack: string[] = [];
  let redoStack: string[] = [];
  let panning = false;
  let hints = false;
  let editing: Shape | undefined;
  let last = 'Ready';

  /* ---------- Keys: printed letters, two contexts ---------- */

  const keys: Shortcutter = createShortcutter({ target: stage, mac, match: 'key' });
  const board = { context: 'board' } as const;
  const stay = { ...board, preventDefault: true } as const;
  const repeat = { ...stay, phases: ['down', 'press'] } as const;

  keys.contexts.activate('preview');
  keys.listen('Enter', () => options.onOpen(), {
    context: 'preview',
    preventDefault: true,
    description: 'Open the editor',
  });
  keys.listen('Space', () => options.onOpen(), {
    context: 'preview',
    preventDefault: true,
    description: 'Open the editor',
  });

  for (const { tool: t, key, name } of TOOLS) {
    keys.listen(key as 'V', () => setTool(t), { ...board, description: name });
  }
  // One listener for every colour: which digit was pressed comes in the detail.
  keys.listen('Digit*', (_event, { shortcut }) => setFill(FILLS[Number(shortcut) - 1]), {
    ...board,
    description: 'Fill colour (1–4)',
  });
  keys.listen('Enter', () => enter(), { ...stay, description: 'Add the shape, or edit the text' });
  keys.listen('Arrow*', (_e, { shortcut }) => nudge(shortcut, 1), {
    ...repeat,
    description: 'Nudge',
  });
  keys.listen('Shift+Arrow*', (_e, { shortcut }) => nudge(shortcut, 10), {
    ...repeat,
    description: 'Nudge by 10',
  });
  keys.listen('ControlOrMeta+Z', () => undo(), {
    ...repeat,
    description: 'Undo (hold to keep going)',
  });
  keys.listen('ControlOrMeta+Shift+Z', () => redo(), { ...repeat, description: 'Redo' });
  keys.listen('ControlOrMeta+D', () => duplicate(), { ...stay, description: 'Duplicate' });
  keys.listen('ControlOrMeta+A', () => selectAll(), { ...stay, description: 'Select all' });
  keys.listen('Backspace', () => remove(), { ...stay, description: 'Delete' });
  keys.listen('Delete', () => remove(), { ...stay, description: 'Delete' });
  keys.listen('Escape', () => escape(), { ...stay, description: 'Deselect, then quit' });
  // Hold Space: the hand, for as long as it is held.
  keys.listen('Space', (_event, { phase }) => setPanning(phase !== 'up'), {
    ...stay,
    phases: ['down', 'press', 'up'], // press: preventDefault covers key repeat too
    description: 'Hold to pan',
  });
  // Hold Alt: every key, on the toolbar.
  keys.listen('Alt', (_event, { phase }) => setHints(phase === 'down'), {
    ...stay,
    phases: ['down', 'up'],
    description: 'Hold to show the keys',
  });
  // While typing in a text shape, only these: the tool letters type.
  keys.listen('Escape', () => finishText(false), {
    context: 'text',
    ignoreInputs: false,
    preventDefault: true, // the browser would close the dialog
    description: 'Cancel',
  });
  keys.listen('Enter', () => finishText(true), {
    context: 'text',
    ignoreInputs: false,
    description: 'Done',
  });

  /* ---------- Commands ---------- */

  const byId = (id: number) => shapes.find((s) => s.id === id);
  const selection = () => shapes.filter((s) => selected.has(s.id));

  function remember(): void {
    undoStack.push(JSON.stringify(shapes));
    if (undoStack.length > 200) undoStack.shift();
    redoStack = [];
  }

  function setTool(next: Tool): void {
    tool = next;
    // A new shape is next: a colour picked now is for it, not for the shape selected before.
    if (next !== 'select' && next !== 'hand') selected = new Set();
    last = TOOLS.find((t) => t.tool === next)!.name;
    render();
  }

  function setFill(next: Fill | undefined): void {
    if (!next) return;
    fill = next;
    if (selected.size) {
      remember();
      for (const s of selection()) s.fill = next;
    }
    last = `Fill ${next}`;
    render();
  }

  function add(kind: Kind, x: number, y: number, w: number, h: number): Shape {
    remember();
    const shape: Shape = {
      id: nextId++,
      kind,
      x,
      y,
      w,
      h,
      fill,
      ...(kind === 'text' ? { text: 'Text' } : {}),
    };

    shapes.push(shape);
    selected = new Set([shape.id]);
    return shape;
  }

  /** The size a shape gets without dragging: Enter, or a click. */
  const sizeOf = (kind: Kind) => (kind === 'text' ? { w: 360, h: 90 } : { w: 260, h: 260 });

  /** Enter: a shape tool adds one in the middle of the view; on a text, edits it. */
  function enter(): void {
    const one = selection()[0];

    if (one?.kind === 'text' && tool === 'select') return startText(one);
    if (tool === 'select' || tool === 'hand') return;
    const { w, h } = sizeOf(tool);
    const cx = view.x + W / view.zoom / 2;
    const cy = view.y + H / view.zoom / 2;
    const shape = add(tool, cx - w / 2, cy - h / 2, w, h);

    last = `Added a ${tool === 'rect' ? 'rectangle' : tool}`;
    if (shape.kind === 'text') startText(shape);
    else render();
  }

  function nudge(shortcut: string, by: number): void {
    if (!selected.size) return;
    const dir = shortcut.split('+').find((k) => k.startsWith('arrow'))!;
    const dx = dir === 'arrowleft' ? -by : dir === 'arrowright' ? by : 0;
    const dy = dir === 'arrowup' ? -by : dir === 'arrowdown' ? by : 0;

    remember();
    for (const s of selection()) {
      s.x += dx;
      s.y += dy;
    }
    last = by > 1 ? 'Nudge ×10' : 'Nudge';
    render();
  }

  function undo(): void {
    const previous = undoStack.pop();

    if (!previous) return;
    redoStack.push(JSON.stringify(shapes));
    shapes = JSON.parse(previous) as Shape[];
    selected = new Set([...selected].filter((id) => byId(id)));
    last = 'Undo';
    render();
  }

  function redo(): void {
    const next = redoStack.pop();

    if (!next) return;
    undoStack.push(JSON.stringify(shapes));
    shapes = JSON.parse(next) as Shape[];
    last = 'Redo';
    render();
  }

  function duplicate(): void {
    if (!selected.size) return;
    remember();
    const copies = selection().map((s) => ({ ...s, id: nextId++, x: s.x + 40, y: s.y + 40 }));

    shapes.push(...copies);
    selected = new Set(copies.map((s) => s.id));
    last = 'Duplicate';
    render();
  }

  function selectAll(): void {
    selected = new Set(shapes.map((s) => s.id));
    tool = 'select';
    last = 'Select all';
    render();
  }

  function remove(): void {
    if (!selected.size) return;
    remember();
    shapes = shapes.filter((s) => !selected.has(s.id));
    selected = new Set();
    last = 'Delete';
    render();
  }

  function escape(): void {
    if (selected.size || tool !== 'select') {
      selected = new Set();
      tool = 'select';
      last = 'Deselect';
      render();
    } else {
      options.onQuit();
    }
  }

  function setPanning(on: boolean): void {
    if (panning === on) return;
    panning = on;
    render();
  }

  function setHints(on: boolean): void {
    hints = on;
    render();
  }

  /* ---------- Text editing: its own context ---------- */

  function startText(shape: Shape): void {
    editing = shape;
    input.value = shape.text ?? '';
    input.hidden = false;
    placeInput();
    keys.contexts.activate('text');
    input.focus();
    input.select();
    last = 'Typing: the tool letters type';
    render();
  }

  function finishText(keep: boolean): void {
    if (!editing) return;
    if (keep && input.value !== editing.text) {
      remember();
      byId(editing.id)!.text = input.value || 'Text';
    }
    editing = undefined;
    input.hidden = true;
    keys.contexts.activate('board');
    stage.focus({ preventScroll: true });
    last = keep ? 'Text' : 'Cancelled';
    render();
  }

  input.addEventListener('blur', () => finishText(true));

  function placeInput(): void {
    if (!editing) return;
    const box = stage.getBoundingClientRect();
    const sx = box.width / (W / view.zoom);

    input.style.left = `${(editing.x - view.x) * sx}px`;
    input.style.top = `${(editing.y - view.y) * sx}px`;
    input.style.width = `${editing.w * sx}px`;
    input.style.height = `${editing.h * sx}px`;
    input.style.fontSize = `${editing.h * 0.7 * sx}px`;
  }

  /* ---------- Pointer: select, move, draw, pan ---------- */

  type Drag =
    | { kind: 'move'; from: { x: number; y: number }; start: Shape[]; moved: boolean }
    | { kind: 'draw'; shape: Shape; from: { x: number; y: number } }
    | { kind: 'pan'; from: { x: number; y: number }; view: typeof view };
  let drag: Drag | undefined;

  function toWorld(event: PointerEvent): { x: number; y: number } {
    const box = svg.getBoundingClientRect();

    return {
      x: view.x + ((event.clientX - box.left) / box.width) * (W / view.zoom),
      y: view.y + ((event.clientY - box.top) / box.height) * (H / view.zoom),
    };
  }

  svg.addEventListener('pointerdown', (event) => {
    if (keys.contexts.isActive('preview')) return;
    const at = toWorld(event);

    svg.setPointerCapture(event.pointerId);
    if (panning || tool === 'hand') {
      drag = { kind: 'pan', from: { x: event.clientX, y: event.clientY }, view: { ...view } };
      return;
    }
    if (tool === 'select') {
      const hit = [...shapes]
        .reverse()
        .find((s) => at.x >= s.x && at.x <= s.x + s.w && at.y >= s.y && at.y <= s.y + s.h);

      if (!hit) {
        selected = new Set();
        render();
        return;
      }
      if (event.shiftKey) {
        if (selected.has(hit.id)) selected.delete(hit.id);
        else selected.add(hit.id);
      } else if (!selected.has(hit.id)) {
        selected = new Set([hit.id]);
      }
      drag = { kind: 'move', from: at, start: selection().map((s) => ({ ...s })), moved: false };
      render();
      return;
    }
    const shape = add(tool, at.x, at.y, 1, 1);

    drag = { kind: 'draw', shape, from: at };
    render();
  });

  svg.addEventListener('pointermove', (event) => {
    if (!drag) return;
    const at = toWorld(event);

    if (drag.kind === 'pan') {
      const box = svg.getBoundingClientRect();
      const k = W / view.zoom / box.width;

      view.x = drag.view.x - (event.clientX - drag.from.x) * k;
      view.y = drag.view.y - (event.clientY - drag.from.y) * k;
    } else if (drag.kind === 'move') {
      if (!drag.moved) remember(); // a click only selects: nothing to undo
      drag.moved = true;
      for (const start of drag.start) {
        const s = byId(start.id)!;

        s.x = start.x + at.x - drag.from.x;
        s.y = start.y + at.y - drag.from.y;
      }
    } else {
      // Shift held right now (not when the drag began): a square, a circle, an even triangle.
      let w = at.x - drag.from.x;
      let h = at.y - drag.from.y;

      if (keys.isPressed('Shift')) {
        const side = Math.max(Math.abs(w), Math.abs(h));

        w = Math.sign(w || 1) * side;
        h = Math.sign(h || 1) * side;
      }
      Object.assign(drag.shape, {
        x: Math.min(drag.from.x, drag.from.x + w),
        y: Math.min(drag.from.y, drag.from.y + h),
        w: Math.max(8, Math.abs(w)),
        h: Math.max(8, Math.abs(h)),
      });
    }
    render();
  });

  svg.addEventListener('pointerup', () => {
    // A click instead of a drag: the usual size, around the pointer.
    if (drag?.kind === 'draw' && drag.shape.w <= 8 && drag.shape.h <= 8) {
      const { w, h } = sizeOf(drag.shape.kind);

      Object.assign(drag.shape, { x: drag.from.x - w / 2, y: drag.from.y - h / 2, w, h });
    }
    if (drag?.kind === 'draw' && drag.shape.kind === 'text') startText(drag.shape);
    if (drag?.kind === 'draw')
      last = `Drew a ${drag.shape.kind === 'rect' ? 'rectangle' : drag.shape.kind}`;
    drag = undefined;
    render();
  });

  svg.addEventListener(
    'wheel',
    (event) => {
      if (keys.contexts.isActive('preview')) return;
      event.preventDefault();
      view.zoom = clamp(view.zoom * (event.deltaY < 0 ? 1.1 : 0.9), 0.5, 3);
      render();
    },
    { passive: false },
  );

  /* ---------- Drawing ---------- */

  let colors: Record<Fill | 'bg' | 'line', string> = readColors();

  function readColors() {
    const css = getComputedStyle(stage);
    const v = (name: string) => css.getPropertyValue(name).trim();

    return {
      red: v('--red'),
      cobalt: v('--cobalt'),
      yellow: v('--yellow'),
      ink: v('--fg'),
      bg: v('--bg-2'),
      line: v('--line-soft'),
    };
  }

  new MutationObserver(() => {
    colors = readColors();
    render();
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  const esc = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

  function shapeSvg(s: Shape): string {
    const color = colors[s.fill];

    switch (s.kind) {
      case 'rect':
        return `<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" fill="${color}"/>`;
      case 'ellipse':
        return `<ellipse cx="${s.x + s.w / 2}" cy="${s.y + s.h / 2}" rx="${s.w / 2}" ry="${s.h / 2}" fill="${color}"/>`;
      case 'triangle':
        return `<polygon points="${s.x + s.w / 2},${s.y} ${s.x + s.w},${s.y + s.h} ${s.x},${s.y + s.h}" fill="${color}"/>`;
      case 'text':
        return editing?.id === s.id
          ? ''
          : `<text x="${s.x}" y="${s.y + s.h * 0.78}" font-size="${s.h * 0.8}" font-weight="600" font-family="Jost Variable, Jost, sans-serif" fill="${color}">${esc(s.text ?? '')}</text>`;
    }
  }

  function render(): void {
    svg.setAttribute('viewBox', `${view.x} ${view.y} ${W / view.zoom} ${H / view.zoom}`);
    const grid = `<pattern id="board-grid" width="100" height="100" patternUnits="userSpaceOnUse"><path d="M100 0H0V100" fill="none" stroke="${colors.line}" stroke-width="2"/></pattern>`;
    const outlines = selection()
      .map(
        (s) =>
          `<rect x="${s.x - 8}" y="${s.y - 8}" width="${s.w + 16}" height="${s.h + 16}" fill="none" stroke="${colors.cobalt}" stroke-width="${4 / view.zoom}" stroke-dasharray="${16 / view.zoom} ${10 / view.zoom}"/>`,
      )
      .join('');

    svg.innerHTML = `<defs>${grid}</defs><rect x="${view.x - W}" y="${view.y - H}" width="${W * 4}" height="${H * 4}" fill="${colors.bg}"/><rect x="${view.x - W}" y="${view.y - H}" width="${W * 4}" height="${H * 4}" fill="url(#board-grid)"/>${shapes.map(shapeSvg).join('')}${outlines}`;
    stage.dataset.tool = panning ? 'hand' : tool;
    placeInput();
    const state = snapshot();

    listeners.forEach((listener) => listener(state));
  }

  function snapshot(): BoardState {
    return {
      tool,
      fill,
      selected: selected.size,
      canUndo: undoStack.length > 0,
      canRedo: redoStack.length > 0,
      panning,
      editing: Boolean(editing),
      hints,
      last,
    };
  }

  /* ---------- The preview: an autopilot builds a composition ---------- */

  /** `hold`: the key stays down, and the command repeats this many times. */
  type Step = { keys: string; label: string; run: () => void; hold?: number };
  let autopilot: ReturnType<typeof setTimeout> | undefined;

  /** Builds the starter composition's left half, next to what is already there. */
  const STEPS: Step[] = [
    { keys: 'R', label: 'Rectangle', run: () => setTool('rect') },
    { keys: 'Digit2', label: 'Cobalt', run: () => setFill('cobalt') },
    { keys: 'Enter', label: 'Add it', run: () => enter() },
    {
      keys: 'Shift+ArrowLeft',
      label: 'Hold: nudge by 10',
      run: () => nudge('shift+arrowleft', 10),
      hold: 40,
    },
    {
      keys: 'Shift+ArrowUp',
      label: 'Hold: nudge by 10',
      run: () => nudge('shift+arrowup', 10),
      hold: 20,
    },
    { keys: 'O', label: 'Ellipse', run: () => setTool('ellipse') },
    { keys: 'Digit1', label: 'Red', run: () => setFill('red') },
    { keys: 'Enter', label: 'Add it', run: () => enter() },
    {
      keys: 'Shift+ArrowLeft',
      label: 'Hold: nudge by 10',
      run: () => nudge('shift+arrowleft', 10),
      hold: 20,
    },
    { keys: 'ControlOrMeta+D', label: 'Duplicate', run: () => duplicate() },
    { keys: 'Digit3', label: 'Yellow', run: () => setFill('yellow') },
    { keys: 'ControlOrMeta+Z', label: 'Undo', run: () => undo() },
    { keys: 'ControlOrMeta+Shift+Z', label: 'Redo', run: () => redo() },
    { keys: 'Escape', label: 'Deselect', run: () => escape() },
  ];

  /** The autopilot's canvas: room on the left for the shapes it adds. */
  function clear(): void {
    reset();
    shapes = shapes.filter((s) => s.id > 2);
    render();
  }

  function startPreview(onStep: (keys: string, label: string) => void): void {
    stopPreview();
    clear();
    keys.contexts.activate('preview');
    let i = 0;
    const next = () => {
      const step = STEPS[i % STEPS.length]!;

      if (i > 0 && i % STEPS.length === 0) clear();
      onStep(step.keys, step.label);
      i++;
      repeat(step.run, step.hold ?? 1);
    };
    const repeat = (run: () => void, left: number) => {
      run();
      autopilot = left > 1 ? setTimeout(repeat, 30, run, left - 1) : setTimeout(next, 1100);
    };

    autopilot = setTimeout(next, 600);
  }

  function stopPreview(): void {
    clearTimeout(autopilot);
    autopilot = undefined;
  }

  function reset(): void {
    shapes = starter();
    nextId = 6;
    selected = new Set();
    tool = 'select';
    fill = 'red';
    view = { x: 0, y: 0, zoom: 1 };
    undoStack = [];
    redoStack = [];
    last = 'Ready';
    render();
  }

  function startEditing(): void {
    stopPreview();
    reset();
    keys.contexts.activate('board');
  }

  render();

  return {
    keys,
    onChange(listener: (state: BoardState) => void) {
      listeners.add(listener);
      listener(snapshot());
    },
    setTool,
    setFill: (index: number) => setFill(FILLS[index]),
    undo,
    redo,
    startPreview,
    startEditing,
    label: (shortcut: string) => formatShortcut(shortcut, { mac }),
  };
}
