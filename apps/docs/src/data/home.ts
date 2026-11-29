/**
 * Content of the home page grids. Links point at the docs sections that cover each feature today;
 * they move to /features/… and /examples/… once those pages exist.
 */

export type Shape = 'square' | 'circle' | 'triangle' | 'bar';
export type Tone = 'cobalt' | 'red' | 'yellow' | 'ink';

export type Feature = { name: string; line: string; href: string; shape: Shape; tone: Tone };

export const FEATURES: Feature[] = [
  {
    name: 'Contexts',
    line: 'Groups of shortcuts, several active at once.',
    href: '/docs/#contexts',
    shape: 'square',
    tone: 'cobalt',
  },
  {
    name: 'Key phases',
    line: 'Press, repeat and release in one handler.',
    href: '/docs/#phases',
    shape: 'circle',
    tone: 'red',
  },
  {
    name: 'Sequences',
    line: 'G then I, as in Gmail and Vim.',
    href: '/docs/guides/websites/#go-to-sequences',
    shape: 'triangle',
    tone: 'yellow',
  },
  {
    name: 'Wildcards',
    line: 'Digit*, Arrow*, Key*: one handler for a key family.',
    href: '/docs/guides/apps/#tools',
    shape: 'bar',
    tone: 'ink',
  },
  {
    name: 'Help screens',
    line: 'Descriptions in, a list for the help dialog out.',
    href: '/docs/guides/apps/#show-what-is-available',
    shape: 'circle',
    tone: 'cobalt',
  },
  {
    name: 'Key labels',
    line: '⌘K on macOS, Ctrl+K elsewhere.',
    href: '/docs/guides/keyboard-layouts/#labels-that-match-the-keyboard',
    shape: 'triangle',
    tone: 'red',
  },
  {
    name: 'Rebindable keys',
    line: 'Users change shortcuts; you save JSON.',
    href: '/docs/guides/customizable-shortcuts/#let-users-change-them',
    shape: 'square',
    tone: 'yellow',
  },
  {
    name: 'Conflict checks',
    line: 'Know a combination is taken before it is.',
    href: '/docs/guides/customizable-shortcuts/#contexts-that-are-active-together',
    shape: 'bar',
    tone: 'red',
  },
  {
    name: 'Shortcut recorder',
    line: 'Press keys, get a shortcut string.',
    href: '/docs/guides/customizable-shortcuts/#the-settings-screen',
    shape: 'circle',
    tone: 'yellow',
  },
  {
    name: 'Pressed keys',
    line: 'What is held right now, for games.',
    href: '/docs/guides/games/#read-held-keys-in-the-game-loop',
    shape: 'square',
    tone: 'red',
  },
  {
    name: 'Keyboard layouts',
    line: 'Physical keys or printed letters.',
    href: '/docs/guides/keyboard-layouts/',
    shape: 'bar',
    tone: 'cobalt',
  },
  {
    name: 'Type-safe strings',
    line: "'Ctlr+K' is a compile error.",
    href: '/docs/#your-first-shortcut',
    shape: 'triangle',
    tone: 'ink',
  },
  {
    name: 'Input guard',
    line: 'Quiet while people type.',
    href: '/docs/guides/accessibility/#typing-is-safe-by-default',
    shape: 'square',
    tone: 'ink',
  },
  {
    name: 'No stuck keys',
    line: 'Released on blur, hide and alt-tab.',
    href: '/docs/guides/games/#no-stuck-keys',
    shape: 'circle',
    tone: 'red',
  },
  {
    name: 'SSR-safe',
    line: 'Imports on the server, listens in the browser.',
    href: '/docs/guides/websites/#server-rendering',
    shape: 'bar',
    tone: 'yellow',
  },
  {
    name: 'Tiny, zero deps',
    // {size}: the core's measured size, filled in by index.astro, so the tile never overstates it.
    line: '{size} gzipped for the core; extras on demand.',
    href: '/docs/migrate/',
    shape: 'triangle',
    tone: 'cobalt',
  },
];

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
export const EXAMPLES: { name: string; uses: string; keys: string[]; tone: Tone; href: string }[] =
  [
    {
      name: 'Design tool',
      uses: 'Contexts, phases, wildcards',
      keys: ['V', 'Space'],
      tone: 'cobalt',
      href: '/docs/guides/apps/',
    },
    {
      name: 'Inbox',
      uses: 'Sequences, help screen, input guard',
      keys: ['G', 'I'],
      tone: 'yellow',
      href: '/docs/guides/websites/',
    },
    {
      name: 'Game',
      uses: 'Pressed keys, no stuck keys, layouts',
      keys: ['Shift+W'],
      tone: 'red',
      href: '/docs/guides/games/',
    },
    {
      name: 'Settings',
      uses: 'Keymap, recorder, conflict checks',
      keys: ['ControlOrMeta+Comma'],
      tone: 'ink',
      href: '/docs/guides/customizable-shortcuts/',
    },
  ];

export const INSTALL = [
  { id: 'pnpm', label: 'pnpm', command: 'pnpm add shortcutter' },
  { id: 'npm', label: 'npm', command: 'npm install shortcutter' },
  { id: 'yarn', label: 'yarn', command: 'yarn add shortcutter' },
  { id: 'ai', label: 'AI', command: 'npx skills add mrpiotr-dev/shortcutter' },
] as const;
