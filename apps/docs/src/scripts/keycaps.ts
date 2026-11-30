// Keycaps for the visitor's platform: labels from shortcutter/format, modifier symbols drawn.
import { formatKeys, formatShortcut } from 'shortcutter/format';
import { keyIconSvg } from '../data/key-icons';

const nav = navigator as Navigator & { userAgentData?: { platform?: string } };

export const mac = /mac|iphone|ipad|ipod/i.test(nav.userAgentData?.platform ?? nav.platform ?? '');

/** Labels for keys or a shortcut string: ⌘ ⇧ K on macOS, Ctrl Shift K elsewhere, modifiers first. */
export const labelsOf = (keys: string[] | string) => formatKeys(keys, { mac });

/** One line of text, for titles and logs: `⇧ + ⌘ + K` or `Ctrl + Shift + K`. */
export const shortcutText = (keys: string[] | string) =>
  formatShortcut(keys, { mac, separator: ' + ' });

/** A `<kbd>` for one label, with the drawn symbol for modifiers. */
export function keycap(label: string, className = 'keycap'): HTMLElement {
  const kbd = document.createElement('kbd');
  const svg = keyIconSvg(label);

  kbd.className = className;
  if (svg) kbd.innerHTML = svg;
  else kbd.textContent = label;
  return kbd;
}

/**
 * Sets an element's text with ⌘ ⇧ ⌥ ⌃ ↩ ⇥ ⌫ drawn as in keycaps: as plain characters they come from
 * a fallback font, too small or too large beside the letters. For labels and messages in running text.
 */
export function setKeyText(el: Element, text: string): void {
  el.replaceChildren(
    ...text
      .split(/([⌘⇧⌥⌃↩⇥⌫])/)
      .filter(Boolean)
      .map((part) => {
        const svg = keyIconSvg(part);

        if (!svg) return part;
        const template = document.createElement('template');

        template.innerHTML = svg;
        return template.content.firstChild!;
      }),
  );
}

/** Keycaps for a shortcut or a list of keys, in a `.keys` group. */
export function keycaps(keys: string[] | string, className = 'keycap'): HTMLElement {
  const span = document.createElement('span');

  span.className = 'keys';
  span.append(...labelsOf(keys).map((label) => keycap(label, className)));
  return span;
}

/** Re-renders server-drawn `[data-shortcut]` keycaps (Windows labels) for this platform. */
export function renderShortcuts(root: ParentNode = document): void {
  root.querySelectorAll<HTMLElement>('[data-shortcut]').forEach((el) => {
    const className = el.dataset.size === 'chip' ? 'kbd-chip' : 'keycap';

    el.replaceChildren(...labelsOf(el.dataset.shortcut!).map((label) => keycap(label, className)));
  });
}

/** Fills `.kbd-chip[data-chip-shortcut]` chips on buttons with this platform's keys. */
export function renderChips(root: ParentNode = document): void {
  root.querySelectorAll<HTMLElement>('.kbd-chip[data-chip-shortcut]').forEach((chip) => {
    const shortcut = chip.dataset.chipShortcut!;

    chip.replaceChildren();
    labelsOf(shortcut).forEach((label, index) => {
      if (index > 0) chip.append(' ');
      const svg = keyIconSvg(label);

      if (svg) chip.insertAdjacentHTML('beforeend', svg);
      else chip.append(label);
    });
    chip.title = `Keyboard shortcut: ${shortcutText(shortcut)}`;
  });
}
