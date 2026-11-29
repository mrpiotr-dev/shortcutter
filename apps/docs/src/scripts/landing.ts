// The home page dogfoods shortcutter: every key interaction below goes through it.
import { createShortcutter, type ShortcutHandler, type ShortcutInfo } from 'shortcutter';
import { createSequences } from 'shortcutter/sequences';
import { SPONSOR_URL } from '../data/sponsors';
import { mountContextsDemo } from './contexts-demo';
import { createGame } from './game';
import { keycaps, mac, renderChips, renderShortcuts, shortcutText } from './keycaps';

const GITHUB = 'https://github.com/mrpiotr-dev/shortcutter';

const shortcutter = createShortcutter({ mac });
const $ = <T extends Element>(selector: string) => document.querySelector<T>(selector)!;
const smooth = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');

/* ---------- Event log under the hero ---------- */

const logEl = $<HTMLOListElement>('[data-log]');
const contextsEl = $<HTMLElement>('[data-contexts]');

function logLine(keys: string, phase: string, context = '–'): HTMLLIElement {
  const item = document.createElement('li');

  item.innerHTML =
    '<span class="log-keys"></span><span class="log-phase"></span><span class="log-context"></span>';
  item.children[0]!.textContent = keys;
  item.children[1]!.textContent = phase;
  item.children[2]!.textContent = context;
  item.dataset.phase = phase;
  logEl.querySelector('.log-empty')?.remove();
  logEl.prepend(item);
  while (logEl.children.length > 5) logEl.lastElementChild!.remove();
  return item;
}

// Every down, press and up of whatever is held, matched or not. observe() runs before handlers.
shortcutter.observe((_event, { phase, shortcut }) => {
  logLine(shortcutText(shortcut.split('+')), phase);
});

const renderContexts = () =>
  (contextsEl.textContent = shortcutter.contexts.active().join(', ') || 'none');

/** Wraps a handler so its log line shows the context that matched. */
const track =
  (handler: ShortcutHandler = () => {}): ShortcutHandler =>
  (event, detail) => {
    const line = logEl.firstElementChild as HTMLElement | null;

    if (line && !line.classList.contains('log-empty')) {
      line.classList.add('matched');
      line.children[2]!.textContent = detail.context;
    }
    handler(event, detail);
  };

/* ---------- Install box ---------- */

const installTabs = [...document.querySelectorAll<HTMLButtonElement>('[data-install-tab]')];
const commandEl = $<HTMLElement>('[data-install-command]');
const noteEl = $<HTMLElement>('[data-install-note]');

function selectInstall(tab: HTMLButtonElement, focus = false): void {
  installTabs.forEach((other) => {
    other.setAttribute('aria-selected', String(other === tab));
    other.tabIndex = other === tab ? 0 : -1;
  });
  commandEl.textContent = tab.dataset.command!;
  noteEl.hidden = tab.dataset.installTab !== 'ai';
  if (focus) tab.focus();
}

installTabs.forEach((tab) => tab.addEventListener('click', () => selectInstall(tab)));

// A second instance on the tab list: arrow keys move between tabs only while it has focus.
const installKeys = createShortcutter({ target: $('.install-tabs'), mac, preventDefault: true });
const moveInstall = (step: number) => () => {
  const index = installTabs.findIndex((tab) => tab.getAttribute('aria-selected') === 'true');

  selectInstall(installTabs[(index + step + installTabs.length) % installTabs.length]!, true);
};

installKeys.listen('ArrowRight', moveInstall(1), { description: 'Next package manager' });
installKeys.listen('ArrowLeft', moveInstall(-1), { description: 'Previous package manager' });

async function copyInstall(): Promise<void> {
  const label = $<HTMLElement>('[data-copy-label]');

  try {
    await navigator.clipboard.writeText(commandEl.textContent ?? '');
    label.textContent = 'Copied';
  } catch {
    label.textContent = 'Select it';
  }
  setTimeout(() => (label.textContent = 'Copy'), 1500);
}

/* ---------- Commands ---------- */

function toggleTheme(): void {
  const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';

  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem('starlight-theme', next);
  } catch {
    // Storage blocked: the theme still changes for this page view.
  }
}

const palette = $<HTMLDialogElement>('[data-palette]');
const help = $<HTMLDialogElement>('[data-help]');
const game = createGame(shortcutter, $<HTMLDialogElement>('[data-game]'));

const commands: Record<string, () => void> = {
  docs: () => location.assign('/docs/'),
  game: () => game.open(),
  features: () => $('#features').scrollIntoView({ behavior: smooth() }),
  migrate: () => location.assign('/docs/migrate/'),
  github: () => window.open(GITHUB, '_blank', 'noopener'),
  theme: toggleTheme,
  copy: () => void copyInstall(),
  help: () => openHelp(),
  sponsor: () => window.open(SPONSOR_URL, '_blank', 'noopener'),
};

$('[data-copy]').addEventListener('click', () => void copyInstall());
$('[data-theme-toggle]').addEventListener('click', toggleTheme);
$('[data-open-palette]').addEventListener('click', () => openPalette());
$('[data-open-game]').addEventListener('click', () => game.open());

/** The page's contexts while no dialog is open. */
function activateBase(): void {
  if (palette.open || help.open) return;
  shortcutter.contexts.activate('default');
  renderContexts();
}

$('[data-game]').addEventListener('game-closed', () => {
  activateBase();
  $<HTMLElement>('[data-open-game]').focus();
});

/* ---------- Page shortcuts ---------- */

shortcutter.listen('ControlOrMeta+K', track(openPalette), {
  preventDefault: true,
  description: 'Open the command palette',
});
shortcutter.listen('C', track(commands.copy), { description: 'Copy the install command' });
shortcutter.listen('T', track(toggleTheme), { description: 'Switch the colour theme' });
shortcutter.listen(
  'Enter',
  track((event) => {
    // Enter on a focused link or button is theirs; on the page itself it starts the game.
    if (document.activeElement && document.activeElement !== document.body) return;
    event.preventDefault();
    game.open();
  }),
  { description: 'See shortcutter in action' },
);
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

const sequences = createSequences(shortcutter);

const trackSequence =
  (handler: () => void) =>
  (_event: KeyboardEvent, { sequence }: { sequence: string }) => {
    logLine(sequence.split(' ').join(' then '), 'sequence', 'default').classList.add('matched');
    handler();
  };

sequences.listen(
  'G G',
  trackSequence(() => window.scrollTo({ top: 0, behavior: smooth() })),
  { description: 'Back to the top' },
);
sequences.listen(
  'G D',
  trackSequence(() => commands.docs!()),
  { description: 'Go to the docs' },
);
sequences.listen(
  'G F',
  trackSequence(() => commands.features!()),
  { description: 'Go to the features' },
);

/* ---------- Help: generated from shortcuts() and sequences() ---------- */

const described = (list: ShortcutInfo[]) => list.filter((info) => info.description);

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

function openHelp(): void {
  if (help.open || palette.open) return;

  type Row = { caps: HTMLElement; description: string };
  const rows = (list: ShortcutInfo[]): Row[] =>
    described(list).map((info) => ({ caps: keycaps(info.keys), description: info.description! }));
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
    ['In the game', rows(shortcutter.shortcuts({ context: 'game' }))],
    ['In the install tabs', rows(installKeys.shortcuts())],
  ];

  $('[data-help-list]').replaceChildren(
    ...groups.map(([title, list]) => {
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
  shortcutter.contexts.activate('help');
  renderContexts();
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
const options = [...palette.querySelectorAll<HTMLLIElement>('[data-command]')];
let selected = 0;

const visible = () => options.filter((option) => !option.hidden);

function select(index: number): void {
  const list = visible();

  selected = list.length ? (index + list.length) % list.length : 0;
  options.forEach((option) => option.setAttribute('aria-selected', 'false'));
  list[selected]?.setAttribute('aria-selected', 'true');
}

function run(option: HTMLElement | undefined): void {
  if (!option) return;
  palette.close();
  commands[option.dataset.command!]?.();
}

function openPalette(): void {
  if (palette.open) return;
  input.value = '';
  options.forEach((option) => (option.hidden = false));
  palette.showModal();
  shortcutter.contexts.activate('palette');
  renderContexts();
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

  options.forEach((option) => (option.hidden = !option.textContent!.toLowerCase().includes(query)));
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

mountContextsDemo($('[data-ctx-demo]'));
renderShortcuts();
renderChips();
activateBase();
