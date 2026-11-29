/**
 * The keyboard-shortcut libraries shortcutter is measured against, and what each one supports.
 * One source for the migration guides (/docs/migrate/) and the internal comparison page.
 *
 * Sizes and the alt-tab results come from `scripts/compare/` (re-run them after bumping a version in
 * `scripts/compare/libraries.mjs`). Features were read from each library's README, type definitions
 * and source for the version listed.
 */

/** `true`: built in (optional entries and adapters count). `false`: not there. A string: partly. */
export type Support = boolean | string;

export type Feature =
  | 'adapters'
  | 'contexts'
  | 'keyup'
  | 'sequences'
  | 'heldKeys'
  | 'modKey'
  | 'typedStrings'
  | 'descriptions'
  | 'keyLabels'
  | 'recorder'
  | 'conflicts'
  | 'overrides';

export type Library = {
  /** Page slug under /docs/migrate/. */
  slug: string;
  name: string;
  version: string;
  /** All exports bundled, minified and gzipped, in kB. React is left out for React-only libraries. */
  gzip: number;
  /** Steps right in the alt-tab test, out of 5 (see the comparison method). Not run without held keys. */
  altTab?: number;
  /** How a pressed key is matched to a shortcut. */
  matches: string;
  features: Record<Feature, Support>;
};

/** Labels in the order tables show them. */
export const FEATURES: Record<Feature, { label: string; gain: string }> = {
  adapters: { label: 'Adapters', gain: 'React, Vue, Svelte and Solid adapters' },
  contexts: { label: 'Contexts', gain: 'Contexts, several active at once' },
  keyup: { label: 'Keyup', gain: 'Keyup and key repeat as phases' },
  sequences: { label: 'Sequences', gain: 'Sequences such as G then I' },
  heldKeys: { label: 'Held keys', gain: 'A query for the keys held right now' },
  modKey: { label: 'Mod key', gain: 'One modifier for ⌘ and Ctrl' },
  typedStrings: { label: 'Typed strings', gain: 'Shortcut typos as compile errors' },
  descriptions: { label: 'Descriptions', gain: 'Descriptions and a list for help screens' },
  keyLabels: { label: 'Key labels', gain: 'Platform labels such as ⌘K or Ctrl+K' },
  recorder: { label: 'Recorder', gain: 'A recorder for settings screens' },
  conflicts: { label: 'Conflicts', gain: 'Conflict checks' },
  overrides: { label: 'User overrides', gain: "Users' changed shortcuts as JSON" },
};

const ALL = (support: Support): Record<Feature, Support> =>
  Object.fromEntries(Object.keys(FEATURES).map((f) => [f, support])) as Record<Feature, Support>;

export const SHORTCUTTER: Library = {
  slug: '',
  name: 'shortcutter',
  version: '0.5',
  gzip: 2.82,
  altTab: 5,
  matches: "physical key by default; printed letter with `match: 'key'`",
  features: ALL(true),
};

export const LIBRARIES: Library[] = [
  {
    slug: 'hotkeys-js',
    name: 'hotkeys-js',
    version: '4.1.3',
    gzip: 4.09,
    altTab: 5,
    matches: 'legacy `keyCode`',
    features: { ...ALL(false), contexts: true, keyup: true, heldKeys: true },
  },
  {
    slug: 'react-hotkeys-hook',
    name: 'react-hotkeys-hook',
    version: '5.4.0',
    gzip: 2.96,
    altTab: 5,
    matches: 'physical key by default; printed character with `useKey`',
    features: {
      ...ALL(false),
      adapters: 'React',
      contexts: true,
      keyup: true,
      sequences: true,
      heldKeys: true,
      modKey: true,
      descriptions: true,
      recorder: true,
    },
  },
  {
    slug: 'tanstack-hotkeys',
    name: '@tanstack/hotkeys',
    version: '0.33.1',
    gzip: 15.02,
    altTab: 5,
    matches: 'printed key by default; physical with `[KeyQ]`',
    features: ALL(true),
  },
  {
    slug: 'tinykeys',
    name: 'tinykeys',
    version: '4.0.1',
    gzip: 0.98,
    altTab: 2,
    matches: '`key` or `code`, whichever matches',
    features: { ...ALL(false), keyup: true, sequences: true, modKey: true },
  },
  {
    slug: 'mousetrap',
    name: 'mousetrap',
    version: '1.6.5',
    gzip: 2.67,
    altTab: 2,
    matches: 'legacy `keyCode`; characters on `keypress`',
    features: { ...ALL(false), keyup: true, sequences: true, modKey: true },
  },
  {
    slug: 'keymaster',
    name: 'keymaster',
    version: '1.6.2',
    gzip: 1.83,
    altTab: 2,
    matches: 'legacy `keyCode`',
    features: { ...ALL(false), contexts: true, heldKeys: true },
  },
  {
    slug: 'github-hotkey',
    name: '@github/hotkey',
    version: '3.1.4',
    gzip: 2.43,
    matches: '`key` (printed character)',
    features: { ...ALL(false), contexts: 'form fields', sequences: true, modKey: true },
  },
];

export function library(slug: string): Library {
  const found = LIBRARIES.find((l) => l.slug === slug);

  if (!found) throw new Error(`Unknown library "${slug}" in src/data/libraries.ts`);
  return found;
}
