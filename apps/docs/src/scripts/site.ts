// Shortcuts shared by every page with the site layout (home, features, examples): the command
// palette, the help screen generated from shortcuts(), Alt hints, the theme switch and go-to
// sequences. Pages import `shortcutter` from here and add their own shortcuts to the same instance.
import {
  createShortcutter,
  type ShortcutDetail,
  type ShortcutHandler,
  type ShortcutInfo,
} from 'shortcutter';
import { createSequences } from 'shortcutter/sequences';
import { SPONSOR_URL } from '../data/sponsors';
import { keycaps, mac, renderChips, renderShortcuts } from './keycaps';

const GITHUB = 'https://github.com/mrpiotr-dev/shortcutter';
const $ = <T extends Element>(selector: string) => document.querySelector<T>(selector)!;

export const shortcutter = createShortcutter({ mac });
export const sequences = createSequences(shortcutter);
export const smooth = (): ScrollBehavior =>
  matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';

/* ---------- Matched shortcuts, for pages that log them ---------- */

const matched = new Set<(detail: Pick<ShortcutDetail, 'context' | 'shortcut'>) => void>();

/** Calls `listener` whenever a site or page shortcut runs (wrapped with `track`). */
export function onMatched(
  listener: (detail: Pick<ShortcutDetail, 'context' | 'shortcut'>) => void,
) {
  matched.add(listener);
}

/** Wraps a handler so pages that log key events can mark the line that matched. */
export const track =
  (handler: ShortcutHandler = () => {}): ShortcutHandler =>
  (event, detail) => {
    matched.forEach((listener) => listener(detail));
    handler(event, detail);
  };

/* ---------- Contexts ---------- */

const palette = $<HTMLDialogElement>('[data-palette]');
const help = $<HTMLDialogElement>('[data-help]');
let base = (): string[] => ['default'];
const contextListeners = new Set<() => void>();

/** Contexts active while no dialog is open; a page may add its own (e.g. a demo's). */
export function setBaseContexts(contexts: () => string[]): void {
  base = contexts;
  activateBase();
}

export function onContextsChange(listener: () => void): void {
  contextListeners.add(listener);
}

export function activateBase(): void {
  if (palette.open || help.open) return;
  shortcutter.contexts.activate(...base());
  contextListeners.forEach((listener) => listener());
}

function activate(...names: string[]): void {
  shortcutter.contexts.activate(...names);
  contextListeners.forEach((listener) => listener());
}

/* ---------- Commands ---------- */

export function toggleTheme(): void {
  const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';

  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem('starlight-theme', next);
  } catch {
    // Storage blocked: the theme still changes for this page view.
  }
}

/** Palette commands by `data-command`; pages add their own. */
export const commands: Record<string, () => void> = {
  docs: () => location.assign('/docs/'),
  features: () => location.assign('/features/'),
  migrate: () => location.assign('/docs/migrate/'),
  github: () => window.open(GITHUB, '_blank', 'noopener'),
  theme: toggleTheme,
  help: () => openHelp(),
  sponsor: () => window.open(SPONSOR_URL, '_blank', 'noopener'),
};

$('[data-theme-toggle]').addEventListener('click', toggleTheme);
$('[data-open-palette]').addEventListener('click', () => openPalette());

/* ---------- Site shortcuts ---------- */

shortcutter.listen('ControlOrMeta+K', track(openPalette), {
  preventDefault: true,
  description: 'Open the command palette',
});
shortcutter.listen('T', track(toggleTheme), { description: 'Switch the colour theme' });
// Like Google Docs and Slack: the Slash key exists on every layout.
shortcutter.listen('ControlOrMeta+Slash', track(openHelp), {
  preventDefault: true,
  description: 'Show all keyboard shortcuts',
});
// Like Gmail: ? is Shift+Slash on US-style layouts only (see the Websites guide).
shortcutter.listen('Shift+Slash', track(openHelp), {
  description: 'Show all keyboard shortcuts (US-style layouts)',
});
shortcutter.listen(
  'Alt',
  track((_event, { phase }) => {
    if (phase === 'down') renderHintBar();
    document.body.classList.toggle('show-hints', phase === 'down');
  }),
  { phases: ['down', 'up'], description: 'Hold to show shortcut hints' },
);

/* ---------- Sequences (optional entry: shortcutter/sequences) ---------- */

const go = (path: string) => () =>
  path.startsWith('#')
    ? document.querySelector(path)?.scrollIntoView({ behavior: smooth() })
    : location.assign(path);

sequences.listen('G G', () => window.scrollTo({ top: 0, behavior: smooth() }), {
  description: 'Back to the top',
});
sequences.listen('G H', go('/'), { description: 'Go home' });
sequences.listen('G D', go('/docs/'), { description: 'Go to the docs' });
sequences.listen('G F', go('/features/'), { description: 'Go to the features' });

/* ---------- Help: generated from shortcuts() and sequences() ---------- */

type Row = { caps: HTMLElement; description: string };
const extraGroups: [string, () => ShortcutInfo[]][] = [];

/** Adds a group to the help screen, e.g. the shortcuts of a demo or of a second instance. */
export function addHelpGroup(title: string, list: () => ShortcutInfo[]): void {
  extraGroups.push([title, list]);
}

const described = (list: ShortcutInfo[]) => list.filter((info) => info.description);
const rows = (list: ShortcutInfo[]): Row[] =>
  described(list).map((info) => ({ caps: keycaps(info.keys), description: info.description! }));

function renderHintBar(): void {
  $('[data-hint-bar]').replaceChildren(
    ...described(shortcutter.shortcuts({ active: true })).map((info) => {
      const item = document.createElement('span');

      item.append(keycaps(info.keys), ` ${info.description}`);
      return item;
    }),
  );
}

function stepCaps(steps: string[][]): HTMLElement {
  const span = document.createElement('span');

  span.className = 'keys';
  steps.forEach((step, index) => {
    if (index > 0) span.append(' then ');
    span.append(keycaps(step));
  });
  return span;
}

export function openHelp(): void {
  if (help.open || palette.open) return;

  const groups: [string, Row[]][] = [
    ['On this page', rows(shortcutter.shortcuts({ active: true }))],
    [
      'Sequences',
      sequences.sequences({ active: true }).map((info) => ({
        caps: stepCaps(info.steps),
        description: info.description ?? info.sequence,
      })),
    ],
    ['In the command palette', rows(shortcutter.shortcuts({ context: 'palette' }))],
    ...extraGroups.map(([title, list]): [string, Row[]] => [title, rows(list())]),
  ];

  $('[data-help-list]').replaceChildren(
    ...groups
      .filter(([, list]) => list.length)
      .map(([title, list]) => {
        const section = document.createElement('section');
        const heading = document.createElement('h3');
        const dl = document.createElement('dl');

        heading.textContent = title;
        for (const { caps, description } of list) {
          const dt = document.createElement('dt');
          const dd = document.createElement('dd');

          dt.append(caps);
          dd.textContent = description;
          dl.append(dt, dd);
        }
        section.append(heading, dl);
        return section;
      }),
  );
  help.showModal();
  activate('help');
}

help.addEventListener('close', activateBase);
help.addEventListener('click', (event) => {
  if (event.target === help) help.close(); // backdrop
});
shortcutter.listen(
  'Escape',
  track(() => help.close()),
  { context: 'help', description: 'Close this list' },
);

/* ---------- Command palette ---------- */

const input = $<HTMLInputElement>('[data-palette-input]');
const options = () => [...palette.querySelectorAll<HTMLLIElement>('[data-command]')];
let selected = 0;

const visible = () => options().filter((option) => !option.hidden);

function select(index: number): void {
  const list = visible();

  selected = list.length ? (index + list.length) % list.length : 0;
  options().forEach((option) => option.setAttribute('aria-selected', 'false'));
  list[selected]?.setAttribute('aria-selected', 'true');
}

function run(option: HTMLElement | undefined): void {
  if (!option) return;
  palette.close();
  commands[option.dataset.command!]?.();
}

export function openPalette(): void {
  if (palette.open) return;
  input.value = '';
  // Commands this page does not provide are left out.
  options().forEach((option) => (option.hidden = !(option.dataset.command! in commands)));
  palette.showModal();
  activate('palette');
  select(0);
  input.focus();
}

palette.addEventListener('close', activateBase);
palette.addEventListener('click', (event) => {
  const option = (event.target as HTMLElement).closest<HTMLElement>('[data-command]');

  if (option) run(option);
  else if (event.target === palette) palette.close(); // backdrop
});
input.addEventListener('input', () => {
  const query = input.value.trim().toLowerCase();

  options().forEach(
    (option) =>
      (option.hidden =
        !(option.dataset.command! in commands) ||
        !option.textContent!.toLowerCase().includes(query)),
  );
  select(0);
});

// These work while typing in the search field, so they opt out of the input guard.
const inPalette = { context: 'palette', ignoreInputs: false, preventDefault: true } as const;

shortcutter.listen(
  'ArrowDown',
  track(() => select(selected + 1)),
  { ...inPalette, phases: ['down', 'press'], description: 'Next command' },
);
shortcutter.listen(
  'ArrowUp',
  track(() => select(selected - 1)),
  { ...inPalette, phases: ['down', 'press'], description: 'Previous command' },
);
shortcutter.listen(
  'Enter',
  track(() => run(visible()[selected])),
  { ...inPalette, description: 'Run the selected command' },
);
shortcutter.listen(
  'Escape',
  track(() => palette.close()),
  { ...inPalette, description: 'Close the palette' },
);

/* ---------- Start ---------- */

renderShortcuts();
renderChips();
activateBase();
