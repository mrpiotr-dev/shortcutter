// The contexts section: toggle contexts and watch shortcutter/keymap report the conflicts.
// It runs on its own shortcutter whose target is a bare EventTarget, so the page's keys never reach it.
import { createShortcutter } from 'shortcutter';
import { createKeymap, type KeymapCommand } from 'shortcutter/keymap';
import { keycaps, mac, shortcutText } from './keycaps';

const noop = () => {};

/** The rows of the demo: context name → shortcuts. Must match the markup in index.astro. */
const COMMANDS = {
  'palette.open': { context: 'palette', keys: 'ControlOrMeta+K', description: 'Open the palette' },
  'palette.up': { context: 'palette', keys: 'ArrowUp', description: 'Previous result' },
  'palette.down': { context: 'palette', keys: 'ArrowDown', description: 'Next result' },
  'editor.link': { context: 'editor', keys: 'ControlOrMeta+K', description: 'Insert a link' },
  'editor.bold': { context: 'editor', keys: 'ControlOrMeta+B', description: 'Bold' },
  'editor.indent': { context: 'editor', keys: 'Tab', description: 'Indent' },
  'dialog.close': { context: 'dialog', keys: 'Escape', description: 'Close' },
  'dialog.confirm': { context: 'dialog', keys: 'Enter', description: 'Confirm' },
  'dialog.save': { context: 'dialog', keys: 'ControlOrMeta+S', description: 'Save the draft' },
  'default.help': { context: 'default', keys: 'Shift+Slash', description: 'Help' },
  'default.save': { context: 'default', keys: 'ControlOrMeta+S', description: 'Save' },
  'default.close': { context: 'default', keys: 'ControlOrMeta+W', description: 'Close' },
} satisfies Record<string, Omit<KeymapCommand, 'run'>>;

type Clash = { keys: string; winner: string; others: string[]; shortcut: string; context: string };

export function mountContextsDemo(root: HTMLElement): void {
  const demo = createShortcutter({ target: new EventTarget(), mac });
  const keymap = createKeymap(
    demo,
    Object.fromEntries(
      Object.entries(COMMANDS).map(([id, command]) => [id, { ...command, run: noop }]),
    ),
    // Two contexts conflict while both are active.
    { overlaps: (a, b) => a === b || (demo.contexts.isActive(a) && demo.contexts.isActive(b)) },
  );

  const boxes = [...root.querySelectorAll<HTMLInputElement>('[data-ctx]')];
  const code = root.querySelector<HTMLElement>('[data-ctx-code]')!;
  const status = root.querySelector<HTMLElement>('[data-ctx-status]')!;

  function render(): void {
    const active = boxes.filter((box) => box.checked).map((box) => box.dataset.ctx!);

    demo.contexts.activate(...active);

    const clashes = new Map<string, Clash>();
    const reserved: { keys: string; what: string; context: string; shortcut: string }[] = [];

    for (const context of active) {
      for (const info of demo.shortcuts({ context })) {
        const keys = shortcutText(info.keys);
        const others = keymap
          .conflicts(info.shortcut, { context })
          .filter((other) => other.context !== context)
          .map((other) => other.context);
        const what = keymap.reserved(info.shortcut);

        if (what) reserved.push({ keys, what, context, shortcut: info.shortcut });
        // Contexts run in activation order, so the first one listed keeps the key.
        if (others.length && !clashes.has(keys)) {
          clashes.set(keys, { keys, winner: context, others, shortcut: info.shortcut, context });
        }
      }
    }

    root.querySelectorAll<HTMLElement>('[data-ctx-key]').forEach((el) => {
      const [context, shortcut] = el.dataset.ctxKey!.split(':') as [string, string];
      const keys = shortcutText(shortcut);
      const clash = clashes.get(keys);
      const on = active.includes(context);

      el.classList.toggle('is-off', !on);
      el.classList.toggle('is-winner', on && clash?.winner === context);
      el.classList.toggle('is-shadowed', on && !!clash && clash.winner !== context);
      el.classList.toggle(
        'is-reserved',
        on && reserved.some((r) => r.context === context && r.shortcut === shortcut),
      );
    });

    const [first] = clashes.values();
    const result = first
      ? keymap
          .conflicts(first.shortcut, { context: first.others[0]! })
          .filter((c) => c.context !== first.others[0])
      : [];

    code.textContent = [
      `shortcutter.contexts.activate(${active.map((name) => `'${name}'`).join(', ')});`,
      '',
      first
        ? `keymap.conflicts('${first.shortcut}', { context: '${first.others[0]}' });`
        : `keymap.conflicts('ControlOrMeta+K', { context: 'editor' });`,
      `// → [${result.map(({ shortcut, context }) => `{ shortcut: '${shortcut}', context: '${context}' }`).join(', ')}]`,
    ].join('\n');

    const lines: HTMLElement[] = [];

    for (const clash of clashes.values()) {
      const line = document.createElement('p');

      line.className = 'ctx-line ctx-line-conflict';
      line.append(
        keycaps(clash.shortcut),
        ` in ${[clash.winner, ...clash.others].join(' and ')}: ${clash.winner} runs it.`,
      );
      lines.push(line);
    }
    for (const r of reserved) {
      const line = document.createElement('p');

      line.className = 'ctx-line ctx-line-reserved';
      line.append(
        keycaps(r.shortcut),
        ` is reserved: ${r.what.toLowerCase()}, pages never get it.`,
      );
      lines.push(line);
    }
    if (!lines.length) {
      const line = document.createElement('p');

      line.className = 'ctx-line ctx-line-ok';
      line.textContent = active.length
        ? 'No conflicts between the active contexts.'
        : 'No context active: no shortcut runs.';
      lines.push(line);
    }

    const count = document.createElement('p');

    count.className = 'ctx-count';
    count.textContent = `${clashes.size} ${clashes.size === 1 ? 'conflict' : 'conflicts'}`;
    status.replaceChildren(count, ...lines);
  }

  boxes.forEach((box) => box.addEventListener('change', render));
  render();
}
