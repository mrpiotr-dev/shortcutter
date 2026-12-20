// The home page: the event log under the hero, the install tabs, Key Rush and the contexts demo.
// The palette, help, hints and go-to sequences come from site.ts, on the same shortcutter.
import { createShortcutter } from 'shortcutter';
import { PACKAGE_MANAGER_KEY, PACKAGE_MANAGERS } from '../data/home';
import { mountContextsDemo } from './contexts-demo';
import { createGame } from './game';
import { mac, shortcutText } from './keycaps';
import {
  activateBase,
  addHelpGroup,
  commands,
  onContextsChange,
  onMatched,
  shortcutter,
  smooth,
  track,
} from './site';

const $ = <T extends Element>(selector: string) => document.querySelector<T>(selector)!;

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

// A matching shortcut marks its line with the context that ran it.
onMatched(({ context }) => {
  const line = logEl.firstElementChild as HTMLElement | null;

  if (line && !line.classList.contains('log-empty')) {
    line.classList.add('matched');
    line.children[2]!.textContent = context;
  }
});

onContextsChange(() => {
  contextsEl.textContent = shortcutter.contexts.active().join(', ') || 'none';
});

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

const isPackageManager = (id: string | null | undefined) =>
  PACKAGE_MANAGERS.some((pm) => pm.id === id);

/** Picks a tab and remembers the package manager, the same setting as the docs' install tabs. */
function pickInstall(tab: HTMLButtonElement, focus = false): void {
  selectInstall(tab, focus);
  if (isPackageManager(tab.dataset.installTab)) {
    try {
      localStorage.setItem(PACKAGE_MANAGER_KEY, tab.dataset.installTab!);
    } catch {
      // Storage blocked: the pick lasts for this page only.
    }
  }
}

// Opens on the package manager picked before, here or in the docs.
try {
  const saved = localStorage.getItem(PACKAGE_MANAGER_KEY);
  const tab = installTabs.find((t) => t.dataset.installTab === saved);

  if (isPackageManager(saved) && tab) selectInstall(tab);
} catch {
  // Storage blocked: pnpm stays first.
}

installTabs.forEach((tab) => tab.addEventListener('click', () => pickInstall(tab)));

// A second instance on the tab list: arrow keys move between tabs only while it has focus.
const installKeys = createShortcutter({ target: $('.install-tabs'), mac, preventDefault: true });
const moveInstall = (step: number) => () => {
  const index = installTabs.findIndex((tab) => tab.getAttribute('aria-selected') === 'true');

  pickInstall(installTabs[(index + step + installTabs.length) % installTabs.length]!, true);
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

$('[data-copy]').addEventListener('click', () => void copyInstall());

/* ---------- Key Rush ---------- */

const game = createGame(shortcutter, $<HTMLDialogElement>('[data-game]'));

$('[data-open-game]').addEventListener('click', () => game.open());
$('[data-game]').addEventListener('game-closed', () => {
  activateBase();
  $<HTMLElement>('[data-open-game]').focus();
});

/* ---------- Page shortcuts and commands ---------- */

commands.game = () => game.open();
commands.copy = () => void copyInstall();
commands.features = () => $('#features').scrollIntoView({ behavior: smooth() });

shortcutter.listen('C', track(commands.copy), { description: 'Copy the install command' });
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

addHelpGroup('In the game', () => shortcutter.shortcuts({ context: 'game' }));
addHelpGroup('In the install tabs', () => installKeys.shortcuts());

mountContextsDemo($('[data-ctx-demo]'));
activateBase();
