/**
 * Drawn modifier symbols for keycaps. The font's ⌘ ⇧ ⌥ ⌃ glyphs come from a fallback font and sit
 * too large and off the baseline next to JetBrains Mono, so keycaps draw them instead: one stroke
 * weight, sized to the capital letters beside them. Used by Astro components and the landing script.
 */
const PATHS: Record<string, { label: string; d: string }> = {
  '⌘': {
    label: 'Command',
    d: 'M15 6v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3V6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3',
  },
  '⇧': { label: 'Shift', d: 'M12 3 3 12.5h5V21h8v-8.5h5z' },
  '⌥': { label: 'Option', d: 'M3 6h5l8 12h5M14 6h7' },
  '⌃': { label: 'Control', d: 'M5 14l7-7 7 7' },
  '↩': { label: 'Return', d: 'M20 4v8H5M9 8l-4 4 4 4' },
  '⇥': { label: 'Tab', d: 'M3 12h14M13 8l4 4-4 4M21 5v14' },
  '⌫': { label: 'Delete', d: 'M8 5h13v14H8l-5-7zM11 9l6 6M17 9l-6 6' },
};

/** Whether `label` (a key label from `shortcutter/format`) has a drawn icon. */
export function hasKeyIcon(label: string): boolean {
  return label in PATHS;
}

/** The inline SVG for a modifier symbol, or `undefined` for labels drawn as text. */
export function keyIconSvg(label: string): string | undefined {
  const icon = PATHS[label];

  if (!icon) return undefined;
  return `<svg class="key-icon" viewBox="0 0 24 24" role="img" aria-label="${icon.label}"><path d="${icon.d}"/></svg>`;
}

const escapeHtml = (text: string) =>
  text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/**
 * Text as HTML, with the modifier symbols in it drawn: for running text such as "⌘K opens a
 * palette", where the font's glyphs would sit out of size next to the letters.
 */
export function withKeyIcons(text: string): string {
  return escapeHtml(text).replace(/[⌘⇧⌥⌃↩⇥⌫]/g, (symbol) => keyIconSvg(symbol)!);
}
