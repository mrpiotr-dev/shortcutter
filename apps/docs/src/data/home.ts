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
