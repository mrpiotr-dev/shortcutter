/**
 * Content of the home page grids. The features live in features.ts; example cards link to the guide
 * each example will be built from, until the /examples/ pages exist.
 */

export type { Shape, Tone } from './features';
import type { Tone } from './features';

export const FRAMEWORKS = [
  { name: 'TypeScript', note: 'any page', href: '/docs/' },
  { name: 'React', note: '@shortcutter/react', href: '/docs/frameworks/react/' },
  { name: 'Vue', note: '@shortcutter/vue', href: '/docs/frameworks/vue/' },
  { name: 'Svelte', note: '@shortcutter/svelte', href: '/docs/frameworks/svelte/' },
  { name: 'Solid', note: '@shortcutter/solid', href: '/docs/frameworks/solid/' },
  { name: 'Script tag', note: 'no build step', href: '/docs/#install' },
];

/** Until the example pages exist, each card opens the guide its example will be built from. */
/** `keys`: shortcuts, each drawn as keycaps for the visitor's platform. */
/** The examples (/examples/*): by kind, with the app each one builds. */
export const EXAMPLES: {
  name: string;
  app: string;
  lead: string;
  uses: string;
  keys: string[];
  tone: Tone;
  href: string;
}[] = [
  {
    name: 'Design tool',
    app: 'Board',
    lead: 'A shape editor: tools on letters, colours on digits, hold Space to pan.',
    uses: 'Contexts, phases, wildcards',
    keys: ['V', 'Space'],
    tone: 'cobalt',
    href: '/examples/design-tool/',
  },
  {
    name: 'Inbox',
    app: 'Postbox',
    lead: 'A mail client: J and K, G then I, search where letters type.',
    uses: 'Sequences, help screen, input guard',
    keys: ['G', 'I'],
    tone: 'yellow',
    href: '/examples/inbox/',
  },
  {
    name: 'Game',
    app: 'Ascent',
    lead: 'A tower climber: held keys every frame, jumps while running.',
    uses: 'Held keys, layouts, no stuck keys',
    keys: ['Space'],
    tone: 'red',
    href: '/examples/game/',
  },
  {
    name: 'Settings',
    app: 'Notes',
    lead: 'Keyboard settings: record a shortcut, catch clashes, keep it after a reload.',
    uses: 'Keymap, recorder, storage',
    keys: ['ControlOrMeta+K'],
    tone: 'ink',
    href: '/examples/settings/',
  },
];

/** The package managers the install snippets offer, here and in the docs (see Install.astro). */
export const PACKAGE_MANAGERS = [
  { id: 'pnpm', add: 'pnpm add', remove: 'pnpm remove' },
  { id: 'npm', add: 'npm install', remove: 'npm uninstall' },
  { id: 'yarn', add: 'yarn add', remove: 'yarn remove' },
] as const;

/**
 * Where the picked package manager is remembered: the key Starlight's `<Tabs syncKey="pkg">` uses, so a pick on
 * the home page and one in the docs are the same setting. Listed on the privacy page.
 */
export const PACKAGE_MANAGER_KEY = 'starlight-synced-tabs__pkg';

export const INSTALL = [
  ...PACKAGE_MANAGERS.map((pm) => ({ id: pm.id, label: pm.id, command: `${pm.add} shortcutter` })),
  { id: 'ai', label: 'AI', command: 'npx skills add mrpiotr-dev/shortcutter' },
] as const;
