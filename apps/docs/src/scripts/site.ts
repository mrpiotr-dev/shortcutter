// Shortcuts shared by every page, landing pages and docs alike: search and commands (⌘K),
// the help screen generated from shortcuts(), Alt hints, the theme switch and go-to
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
  description: 'Search the site and run commands',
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
    ['In search', rows(shortcutter.shortcuts({ context: 'palette' }))],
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

/* ---------- Search and commands (⌘K) ---------- */

const input = $<HTMLInputElement>('[data-palette-input]');
const commandList = $<HTMLUListElement>('[data-palette-commands]');
const commandsHead = $<HTMLElement>('[data-palette-commands-head]');
const pageGroups = $<HTMLElement>('[data-palette-pages]');
const status = $<HTMLElement>('[data-palette-status]');
const options = () => [...palette.querySelectorAll<HTMLLIElement>('[role="option"]')];
let selected = 0;

const visible = () => options().filter((option) => !option.hidden);

function select(index: number): void {
  const list = visible();

  selected = list.length ? (index + list.length) % list.length : 0;
  options().forEach((option) => option.setAttribute('aria-selected', 'false'));
  list[selected]?.setAttribute('aria-selected', 'true');
  list[selected]?.scrollIntoView({ block: 'nearest' });
}

function run(option: HTMLElement | undefined): void {
  if (!option) return;
  palette.close();
  if (option.dataset.href) location.assign(option.dataset.href);
  else commands[option.dataset.command!]?.();
}

function filterCommands(query: string): void {
  const items = [...commandList.querySelectorAll<HTMLLIElement>('[data-command]')];

  items.forEach(
    (item) =>
      (item.hidden =
        !(item.dataset.command! in commands) || !item.textContent!.toLowerCase().includes(query)),
  );
  commandsHead.hidden = items.every((item) => item.hidden);
}

/* Pages: Pagefind's index of the built site (docs and landing pages), loaded on first search. */

type PagefindResult = {
  url: string;
  meta: { title?: string };
  excerpt: string;
  sub_results: { title: string; url: string; excerpt: string }[];
};
type Pagefind = {
  init(): Promise<void>;
  debouncedSearch(
    query: string,
    options?: object,
    ms?: number,
  ): Promise<{ results: { data(): Promise<PagefindResult> }[] } | null>;
};

let pagefind: Promise<Pagefind | undefined> | undefined;

function loadPagefind(): Promise<Pagefind | undefined> {
  const url = '/pagefind/pagefind.js';

  pagefind ??= import(/* @vite-ignore */ url).then(
    async (module: Pagefind) => (await module.init(), module),
    () => undefined, // Not built yet: `astro dev` has no index.
  );
  return pagefind;
}

/** Pagefind's excerpt is HTML with <mark> around the matches: keep the text and the marks only. */
function excerptNodes(html: string): Node[] {
  const doc = new DOMParser().parseFromString(html, 'text/html');

  return [...doc.body.childNodes].map((node) => {
    if (node.nodeName !== 'MARK') return document.createTextNode(node.textContent ?? '');
    const mark = document.createElement('mark');

    mark.textContent = node.textContent;
    return mark;
  });
}

/**
 * The changelog's full page and its "all versions since X" pages repeat the entries of each version's
 * page: search shows the versions themselves.
 */
const searchable = (result: PagefindResult) =>
  !/\/changelog\/(version\/[^/]*\.\.\.[^/]*\/)?$/.test(new URL(result.url, location.href).pathname);

/** "Changelog 0.5.0" for a version's page, which is titled just "Changelog". */
function pageTitle(result: PagefindResult): string {
  const title = (result.meta.title ?? result.url).replace(/ \| shortcutter$/, '');
  const version = /\/changelog\/version\/(\d+)-(\d+)-(\d+)\//.exec(result.url);

  return version ? `${title} ${version.slice(1).join('.')}` : title;
}

function pageOption(result: PagefindResult): HTMLLIElement {
  const page = pageTitle(result);
  // The best-matching section below the page's title; a match in the title opens the page itself.
  const section = result.sub_results.find(
    (sub) => sub.url.includes('#') && !sub.url.endsWith('#_top') && sub.title !== result.meta.title,
  );
  const item = document.createElement('li');
  const title = document.createElement('span');
  const excerpt = document.createElement('span');

  item.setAttribute('role', 'option');
  item.className = 'palette-page';
  item.dataset.href = section?.url ?? result.url;
  title.className = 'palette-page-title';
  title.textContent = section ? `${page} › ${section.title}` : page;
  excerpt.className = 'palette-page-excerpt';
  excerpt.append(...excerptNodes(section?.excerpt ?? result.excerpt));
  item.append(title, excerpt);
  return item;
}

/** Sections of the site; results are grouped by them. */
const SECTIONS: [name: string, test: RegExp][] = [
  ['API reference', /^\/docs\/(api|frameworks\/[^/]+\/api)\//],
  ['Features', /^\/features\//],
  ['Guides', /^\/docs\/guides\//],
  ['Frameworks', /^\/docs\/frameworks\//],
  ['Migrate', /^\/docs\/migrate\//],
  ['Changelog', /^\/docs\/changelog\//],
  ['Docs', /./],
];
const PER_SECTION = 4;

const sectionOf = (url: string) =>
  SECTIONS.find(([, test]) => test.test(new URL(url, location.href).pathname))![0];

/** Groups results by section, sections ordered by their best result, a few results each. */
function renderPages(results: PagefindResult[]): void {
  const groups = new Map<string, PagefindResult[]>();

  for (const result of results) {
    const name = sectionOf(result.url);
    const list = groups.get(name) ?? [];

    if (list.length < PER_SECTION) groups.set(name, [...list, result]);
  }
  pageGroups.replaceChildren(
    ...[...groups].flatMap(([name, list], index) => {
      const head = document.createElement('p');
      const ul = document.createElement('ul');

      head.className = 'palette-group';
      head.id = `palette-pages-${index}`;
      head.textContent = name;
      ul.setAttribute('role', 'group');
      ul.setAttribute('aria-labelledby', head.id);
      ul.append(...list.map(pageOption));
      return [head, ul];
    }),
  );
}

function showStatus(text: string): void {
  status.textContent = text;
  status.hidden = !text;
}

let searchId = 0;

async function searchPages(query: string): Promise<void> {
  const id = ++searchId;

  if (!query) {
    pageGroups.replaceChildren();
    showStatus('');
    return;
  }

  const module = await loadPagefind();

  if (id !== searchId) return;
  if (!module) {
    pageGroups.replaceChildren();
    // `astro dev` serves the index of the last build (src/pagefind-dev.mjs); there is none yet.
    showStatus('Pages show up here after one build: pnpm run build.');
    return;
  }

  const search = await module.debouncedSearch(query, {}, 120);

  if (!search || id !== searchId) return; // A newer query replaced this one.

  // Enough results for every section to fill its few rows.
  const results = (
    await Promise.all(search.results.slice(0, 40).map((result) => result.data()))
  ).filter(searchable);

  if (id !== searchId) return;
  renderPages(results);
  showStatus(results.length || !commandsHead.hidden ? '' : `Nothing found for “${query}”.`);

  // Keep the selection on a command if one is selected; otherwise start at the top.
  select(Math.min(selected, visible().length - 1));
}

export function openPalette(): void {
  if (palette.open) return;
  input.value = '';
  // Commands this page does not provide are left out.
  filterCommands('');
  void searchPages('');
  palette.showModal();
  activate('palette');
  select(0);
  input.focus();
  void loadPagefind(); // Warm up, so the first results come quickly.
}

palette.addEventListener('close', activateBase);
palette.addEventListener('click', (event) => {
  const option = (event.target as HTMLElement).closest<HTMLElement>('[role="option"]');

  if (option) run(option);
  else if (event.target === palette) palette.close(); // backdrop
});
input.addEventListener('input', () => {
  const query = input.value.trim();

  filterCommands(query.toLowerCase());
  select(0);
  void searchPages(query);
});

// These work while typing in the search field, so they opt out of the input guard.
const inPalette = { context: 'palette', ignoreInputs: false, preventDefault: true } as const;

shortcutter.listen(
  'ArrowDown',
  track(() => select(selected + 1)),
  { ...inPalette, phases: ['down', 'press'], description: 'Next result' },
);
shortcutter.listen(
  'ArrowUp',
  track(() => select(selected - 1)),
  { ...inPalette, phases: ['down', 'press'], description: 'Previous result' },
);
shortcutter.listen(
  'Enter',
  track(() => run(visible()[selected])),
  { ...inPalette, description: 'Open the page or run the command' },
);
shortcutter.listen(
  'Escape',
  track(() => palette.close()),
  { ...inPalette, description: 'Close search' },
);

/* ---------- Start ---------- */

renderShortcuts();
renderChips();
activateBase();
