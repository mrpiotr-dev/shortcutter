/**
 * The feature pages (/features/<slug>/) and the home page's feature grid: one entry per feature,
 * with its demo, code in every framework, API links, guides and related features.
 */
import type { Feature as LibraryFeature } from './libraries';

export type Shape = 'square' | 'circle' | 'triangle' | 'bar';
export type Tone = 'cobalt' | 'red' | 'yellow' | 'ink';
export type Framework = 'ts' | 'react' | 'vue' | 'svelte' | 'solid';

/** Which "coming from" box a page shows; see FeaturePage.astro. */
export type ComingFrom =
  | { kind: 'support'; feature: LibraryFeature }
  | { kind: 'alt-tab' }
  | { kind: 'layouts' }
  | { kind: 'size' }
  | { kind: 'all' };

export type Feature = {
  slug: string;
  name: string;
  /** One line for tiles. `{size}` is replaced with the measured core size. */
  line: string;
  shape: Shape;
  tone: Tone;
  /** The opening paragraph of the page. */
  lead: string;
  when: string;
  handles: string;
  /** What it adds to a bundle: a size, then where it comes from. */
  cost: [string, string];
  /** The live demo on the page; see src/scripts/feature-demos.ts. */
  demo: string;
  code: Record<Framework, string>;
  /** [label, href] of the API the code uses. */
  api: [string, string][];
  /** [label, href] of guides that show the feature in use. */
  guides: [string, string][];
  comingFrom: ComingFrom;
  /** Example names (see EXAMPLES in home.ts) that use the feature. */
  examples: string[];
  related: string[];
};

const API = '/docs/api/shortcutter';
const method = (name: string) => `${API}/type-aliases/shortcutter/#${name.toLowerCase()}`;
const option = (name: string) => `${API}/type-aliases/listenoptions/#${name.toLowerCase()}`;
const created = (name: string) => `${API}/type-aliases/shortcutteroptions/#${name.toLowerCase()}`;
const react = (name: string) => `/docs/frameworks/react/api/functions/${name.toLowerCase()}/`;

export const FEATURES: Feature[] = [
  {
    slug: 'contexts',
    name: 'Contexts',
    line: 'Groups of shortcuts, several active at once.',
    shape: 'square',
    tone: 'cobalt',
    lead: 'Every shortcut belongs to a context, and only active contexts run. Give a dialog, a panel or an editor its own context and activate several at once: a key two of them use runs in both, in the order you activated them. The keymap finds those shared keys between contexts that are active together, before they surprise anyone.',
    when: 'The same key means different things in different places: Escape closes a dialog or clears a selection, ⌘K opens a palette or inserts a link.',
    handles:
      'Activation as one list, handlers of a shared key run in that order, shortcuts of inactive contexts kept but silent, help screens that list only what works now, and conflicts between active contexts found on request.',
    cost: ['0 B', 'in the core'],
    demo: 'contexts',
    code: {
      ts: `import { createShortcutter } from 'shortcutter';

const shortcutter = createShortcutter();

shortcutter.listen('ControlOrMeta+K', openPalette, {
  context: 'palette',
});
shortcutter.listen('ControlOrMeta+K', insertLink, {
  context: 'editor',
});

// Both active: ⌘K runs openPalette, then insertLink.
shortcutter.contexts.activate('palette', 'editor', 'default');

// A dialog owns the keyboard, then gives it back.
const before = shortcutter.contexts.active();
shortcutter.contexts.activate('dialog');
shortcutter.contexts.activate(...before);`,
      react: `import { useShortcut, useShortcutter } from '@shortcutter/react';
import { useEffect } from 'react';

function Editor() {
  useShortcut('ControlOrMeta+K', insertLink, {
    context: 'editor',
  });
}

function Dialog() {
  const shortcutter = useShortcutter();

  useEffect(() => {
    const before = shortcutter.contexts.active();

    shortcutter.contexts.activate('dialog');
    return () => shortcutter.contexts.activate(...before);
  }, [shortcutter]);
}`,
      vue: `<script setup lang="ts">
import { useShortcut, useShortcutter } from '@shortcutter/vue';
import { onMounted, onUnmounted } from 'vue';

useShortcut('ControlOrMeta+K', insertLink, {
  context: 'editor',
});

const shortcutter = useShortcutter();
let before: string[] = [];

onMounted(() => {
  before = shortcutter.contexts.active();
  shortcutter.contexts.activate('dialog');
});
onUnmounted(() => shortcutter.contexts.activate(...before));
</script>`,
      svelte: `<script>
  import { getShortcutter, useShortcut } from '@shortcutter/svelte';

  useShortcut('ControlOrMeta+K', insertLink, {
    context: 'editor',
  });

  const shortcutter = getShortcutter();

  $effect(() => {
    const before = shortcutter.contexts.active();

    shortcutter.contexts.activate('dialog');
    return () => shortcutter.contexts.activate(...before);
  });
</script>`,
      solid: `import { createShortcut, useShortcutter } from '@shortcutter/solid';
import { onCleanup, onMount } from 'solid-js';

createShortcut('ControlOrMeta+K', insertLink, {
  context: 'editor',
});

const shortcutter = useShortcutter();

onMount(() => {
  const before = shortcutter.contexts.active();

  shortcutter.contexts.activate('dialog');
  onCleanup(() => shortcutter.contexts.activate(...before));
});`,
    },
    api: [
      ['listen()', method('listen')],
      ['options.context', option('context')],
      ['contexts.activate()', method('activate')],
      ['contexts.active()', method('active')],
      ['contexts.isActive()', method('isActive')],
      ['defaultContext', created('defaultContext')],
      ['useShortcutter()', react('useShortcutter')],
    ],
    guides: [
      ['A modal with its own keys', '/docs/frameworks/react/#a-modal-with-its-own-keys'],
      ['Shortcuts per panel', '/docs/guides/apps/#shortcuts-per-panel'],
      ['Close with Escape', '/docs/guides/websites/#close-with-escape'],
      [
        'Active only on focus',
        '/docs/guides/accessibility/#active-only-on-focus-contexts-or-a-target',
      ],
      ['Contexts in Getting started', '/docs/#contexts'],
    ],
    comingFrom: { kind: 'support', feature: 'contexts' },
    examples: ['Design tool', 'Inbox', 'Game', 'Settings'],
    related: ['conflict-checks', 'help-screens', 'input-guard', 'key-phases'],
  },
  {
    slug: 'key-phases',
    name: 'Key phases',
    line: 'Press, repeat and release in one handler.',
    shape: 'circle',
    tone: 'red',
    lead: 'A handler can run when a shortcut goes down, while the system repeats the key, and when it is released. Hold-to-pan, push-to-talk and peek-while-held become one call.',
    when: 'Something lasts as long as a key is held, or should repeat like the arrow keys do: panning, previews, scrubbing, undo held down.',
    handles:
      'A down once per press, a press for each key repeat, and an up when a key is released, another key joins or the window loses focus, so nothing stays on.',
    cost: ['0 B', 'in the core'],
    demo: 'phases',
    code: {
      ts: `shortcutter.listen(
  'Space',
  (_event, { phase }) => setPanning(phase === 'down'),
  { phases: ['down', 'up'], preventDefault: true },
);

// Keeps going while held, like the system's own arrow keys.
shortcutter.listen('ArrowDown', selectNext, {
  phases: ['down', 'press'],
});`,
      react: `import { useShortcut } from '@shortcutter/react';

function Canvas() {
  const [panning, setPanning] = useState(false);

  useShortcut('Space', (_event, { phase }) => setPanning(phase === 'down'), {
    phases: ['down', 'up'],
    preventDefault: true,
  });
}`,
      vue: `<script setup lang="ts">
import { useShortcut } from '@shortcutter/vue';
import { ref } from 'vue';

const panning = ref(false);

useShortcut('Space', (_event, { phase }) => (panning.value = phase === 'down'), {
  phases: ['down', 'up'],
  preventDefault: true,
});
</script>`,
      svelte: `<script>
  import { useShortcut } from '@shortcutter/svelte';

  let panning = $state(false);

  useShortcut('Space', (_event, { phase }) => (panning = phase === 'down'), {
    phases: ['down', 'up'],
    preventDefault: true,
  });
</script>`,
      solid: `import { createShortcut } from '@shortcutter/solid';
import { createSignal } from 'solid-js';

const [panning, setPanning] = createSignal(false);

createShortcut('Space', (_event, { phase }) => setPanning(phase === 'down'), {
  phases: ['down', 'up'],
  preventDefault: true,
});`,
    },
    api: [
      ['listen()', method('listen')],
      ['options.phases', option('phases')],
      ['Phase', `${API}/type-aliases/phase/`],
      ['ShortcutDetail', `${API}/type-aliases/shortcutdetail/`],
      ['observe()', method('observe')],
      ['options.preventDefault', option('preventDefault')],
      ['useShortcut()', react('useShortcut')],
    ],
    guides: [
      ['Hold for a temporary mode', '/docs/guides/apps/#hold-for-a-temporary-mode'],
      ['Undo and redo that repeat', '/docs/guides/apps/#undo-and-redo'],
      ['Phases in Getting started', '/docs/#phases'],
      ['One-off actions in games', '/docs/guides/games/#one-off-actions'],
      ['No stuck keys', '/docs/guides/games/#no-stuck-keys'],
    ],
    comingFrom: { kind: 'support', feature: 'keyup' },
    examples: ['Design tool', 'Inbox'],
    related: ['no-stuck-keys', 'pressed-keys', 'contexts', 'wildcards'],
  },
  {
    slug: 'sequences',
    name: 'Sequences',
    line: 'G then I, as in Gmail and Vim.',
    shape: 'triangle',
    tone: 'yellow',
    lead: 'Keys pressed one after another, such as G then I for the inbox. Each step is a shortcut, so modifiers and wildcards work, and sequences follow contexts and the input guard like any shortcut.',
    when: 'An app has more destinations than free single keys, or users expect the go-to keys of Gmail, GitHub or Vim.',
    handles:
      'Steps within a timeout, modifier presses that do not count as steps, contexts, typing in fields, and a list for help screens.',
    cost: ['≈ 0.6 kB', 'shortcutter/sequences'],
    demo: 'sequences',
    code: {
      ts: `import { createSequences } from 'shortcutter/sequences';

const sequences = createSequences(shortcutter, { timeout: 1000 });

sequences.listen('G I', goToInbox, {
  description: 'Go to the inbox',
});
sequences.listen('G Shift+P', goToProfile, {
  description: 'Go to your profile',
});

sequences.sequences(); // for help screens, like shortcuts()`,
      react: `import { useSequence } from '@shortcutter/react';

function Navigation() {
  useSequence('G I', goToInbox, {
    description: 'Go to the inbox',
  });
  useSequence('G Shift+P', goToProfile, {
    description: 'Go to your profile',
  });
}`,
      vue: `<script setup lang="ts">
import { useSequence } from '@shortcutter/vue';

useSequence('G I', goToInbox, {
  description: 'Go to the inbox',
});
useSequence('G Shift+P', goToProfile, {
  description: 'Go to your profile',
});
</script>`,
      svelte: `<script>
  import { useSequence } from '@shortcutter/svelte';

  useSequence('G I', goToInbox, {
    description: 'Go to the inbox',
  });
  useSequence('G Shift+P', goToProfile, {
    description: 'Go to your profile',
  });
</script>`,
      solid: `import { createSequence } from '@shortcutter/solid';

createSequence('G I', goToInbox, {
  description: 'Go to the inbox',
});
createSequence('G Shift+P', goToProfile, {
  description: 'Go to your profile',
});`,
    },
    api: [
      ['createSequences()', `${API}/sequences/functions/createsequences/`],
      ['Sequences', `${API}/sequences/type-aliases/sequences/`],
      ['SequenceOptions', `${API}/sequences/type-aliases/sequenceoptions/`],
      ['SequencesOptions', `${API}/sequences/type-aliases/sequencesoptions/`],
      ['SequenceString', `${API}/type-aliases/sequencestring/`],
      ['SequenceInfo', `${API}/sequences/type-aliases/sequenceinfo/`],
      ['useSequence()', react('useSequence')],
    ],
    guides: [
      ['Go-to sequences', '/docs/guides/websites/#go-to-sequences'],
      ['Sequences in React', '/docs/frameworks/react/#sequences'],
      ['Sequences in Vue', '/docs/frameworks/vue/#sequences'],
      ['Sequences in Svelte', '/docs/frameworks/svelte/#sequences'],
      ['Sequences in Solid', '/docs/frameworks/solid/#sequences'],
    ],
    comingFrom: { kind: 'support', feature: 'sequences' },
    examples: ['Inbox'],
    related: ['help-screens', 'wildcards', 'contexts', 'input-guard'],
  },
  {
    slug: 'wildcards',
    name: 'Wildcards',
    line: 'Digit*, Arrow*, Key*: one handler for a key family.',
    shape: 'bar',
    tone: 'ink',
    lead: 'A key may contain `*`: `Digit*` is any digit, `Arrow*` any arrow, `Key*` any letter, `F*` the function keys and `*` any key. The handler is told which keys were pressed.',
    when: 'A family of keys does the same thing with a different value: tabs on 1–9, movement on the arrows, zoom presets, one handler instead of ten.',
    handles:
      'One held key per wildcard and never a modifier, an exact shortcut that wins over wildcards in its context, and ranges as labels: 0–9, ←↑→↓.',
    cost: ['0 B', 'in the core'],
    demo: 'wildcards',
    code: {
      ts: `// Any digit; detail.shortcut is the digit pressed.
shortcutter.listen('Digit*', (_event, { shortcut }) => {
  openTab(Number(shortcut));
});

// An exact shortcut wins over the wildcard in its context.
shortcutter.listen('Digit9', openLastTab);

// Any arrow with Shift: 'arrowup+shift', 'arrowleft+shift', …
shortcutter.listen('Shift+Arrow*', (_event, { shortcut }) => {
  extendSelection(shortcut);
});`,
      react: `import { useShortcut } from '@shortcutter/react';

function Tabs() {
  useShortcut(
    'Digit*',
    (_event, { shortcut }) => openTab(Number(shortcut)),
    { description: 'Open a tab by its number' },
  );
  useShortcut('Digit9', openLastTab, {
    description: 'Open the last tab',
  });
}`,
      vue: `<script setup lang="ts">
import { useShortcut } from '@shortcutter/vue';

useShortcut(
  'Digit*',
  (_event, { shortcut }) => openTab(Number(shortcut)),
  { description: 'Open a tab by its number' },
);
useShortcut('Digit9', openLastTab, {
  description: 'Open the last tab',
});
</script>`,
      svelte: `<script>
  import { useShortcut } from '@shortcutter/svelte';

  useShortcut(
    'Digit*',
    (_event, { shortcut }) => openTab(Number(shortcut)),
    { description: 'Open a tab by its number' },
  );
  useShortcut('Digit9', openLastTab, {
    description: 'Open the last tab',
  });
</script>`,
      solid: `import { createShortcut } from '@shortcutter/solid';

createShortcut(
  'Digit*',
  (_event, { shortcut }) => openTab(Number(shortcut)),
  { description: 'Open a tab by its number' },
);
createShortcut('Digit9', openLastTab, {
  description: 'Open the last tab',
});`,
    },
    api: [
      ['listen()', method('listen')],
      ['ShortcutDetail', `${API}/type-aliases/shortcutdetail/`],
      ['KeyName', `${API}/type-aliases/keyname/`],
      ['isPressed()', method('isPressed')],
      ['formatShortcut()', `${API}/format/functions/formatshortcut/`],
      ['ShortcutString', `${API}/type-aliases/shortcutstring/`],
      ['useShortcut()', react('useShortcut')],
    ],
    guides: [
      ['Tools and zoom presets', '/docs/guides/apps/#tools'],
      ['Read held keys in a game loop', '/docs/guides/games/#read-held-keys-in-the-game-loop'],
      ['Key labels for wildcards', '/docs/guides/keyboard-layouts/#labels-that-match-the-keyboard'],
      [
        'Conflict checks with wildcards',
        '/docs/guides/customizable-shortcuts/#let-users-change-them',
      ],
      ['Getting started', '/docs/'],
    ],
    comingFrom: { kind: 'all' },
    examples: ['Design tool', 'Game'],
    related: ['key-labels', 'pressed-keys', 'conflict-checks', 'key-phases'],
  },
  {
    slug: 'help-screens',
    name: 'Help screens',
    line: 'Descriptions in, a list for the help dialog out.',
    shape: 'circle',
    tone: 'cobalt',
    lead: 'Give a shortcut a description and the registry lists it back, with its keys for this platform and whether it works right now: a help dialog that never goes out of date.',
    when: 'People should find the shortcuts: a ? dialog, hints while a key is held, a cheat sheet in settings, a command palette that shows keys.',
    handles:
      'Keys resolved for the platform, active and inactive contexts, sequences listed the same way, and updates while the dialog stays open.',
    cost: ['0 B', 'in the core; labels from shortcutter/format'],
    demo: 'help',
    code: {
      ts: `import { formatShortcut } from 'shortcutter/format';

shortcutter.listen('ControlOrMeta+K', openPalette, {
  description: 'Open the palette',
});

function renderHelp() {
  const rows = shortcutter
    .shortcuts({ active: true })
    .filter((s) => s.description)
    // '⌘K' on macOS, 'Ctrl+K' elsewhere
    .map((s) => row(formatShortcut(s.keys), s.description));

  help.replaceChildren(...rows);
}

renderHelp();
// Again whenever shortcuts or the active contexts change.
shortcutter.watch(renderHelp);`,
      react: `import { Fragment } from 'react';
import { useShortcuts } from '@shortcutter/react';
import { formatShortcut } from 'shortcutter/format';

function Help() {
  const shortcuts = useShortcuts({ active: true });

  return (
    <dl>
      {shortcuts.map((s) => (
        <Fragment key={\`\${s.context} \${s.shortcut}\`}>
          <dt>{formatShortcut(s.keys)}</dt>
          <dd>{s.description}</dd>
        </Fragment>
      ))}
    </dl>
  );
}`,
      vue: `<script setup lang="ts">
import { useShortcuts } from '@shortcutter/vue';
import { formatShortcut } from 'shortcutter/format';

const shortcuts = useShortcuts({ active: true });
</script>

<template>
  <dl>
    <template
      v-for="s in shortcuts"
      :key="s.context + s.shortcut"
    >
      <dt>{{ formatShortcut(s.keys) }}</dt>
      <dd>{{ s.description }}</dd>
    </template>
  </dl>
</template>`,
      svelte: `<script>
  import { useShortcuts } from '@shortcutter/svelte';
  import { formatShortcut } from 'shortcutter/format';

  const shortcuts = useShortcuts({ active: true });
</script>

<dl>
  {#each shortcuts.current as s (s.context + s.shortcut)}
    <dt>{formatShortcut(s.keys)}</dt>
    <dd>{s.description}</dd>
  {/each}
</dl>`,
      solid: `import { createShortcuts } from '@shortcutter/solid';
import { formatShortcut } from 'shortcutter/format';
import { For } from 'solid-js';

function Help() {
  const shortcuts = createShortcuts({ active: true });

  return (
    <dl>
      <For each={shortcuts()}>
        {(s) => (
          <>
            <dt>{formatShortcut(s.keys)}</dt>
            <dd>{s.description}</dd>
          </>
        )}
      </For>
    </dl>
  );
}`,
    },
    api: [
      ['options.description', option('description')],
      ['shortcuts()', method('shortcuts')],
      ['ShortcutInfo', `${API}/type-aliases/shortcutinfo/`],
      ['ShortcutsFilter', `${API}/type-aliases/shortcutsfilter/`],
      ['watch()', method('watch')],
      ['formatShortcut()', `${API}/format/functions/formatshortcut/`],
      ['useShortcuts()', react('useShortcuts')],
    ],
    guides: [
      ['Show what is available', '/docs/guides/apps/#show-what-is-available'],
      [
        'Help dialog and keyboard layouts',
        '/docs/guides/websites/#help-dialog-and-keyboard-layouts',
      ],
      ['A help screen in React', '/docs/frameworks/react/#a-help-screen'],
      ['A live help screen in React', '/docs/frameworks/react/#a-live-help-screen'],
      [
        'Tell users which shortcuts exist',
        '/docs/guides/accessibility/#tell-users-which-shortcuts-exist',
      ],
    ],
    comingFrom: { kind: 'support', feature: 'descriptions' },
    examples: ['Inbox', 'Design tool', 'Game', 'Settings'],
    related: ['key-labels', 'contexts', 'sequences', 'rebindable-keys'],
  },
  {
    slug: 'key-labels',
    name: 'Key labels',
    line: '⌘K on macOS, Ctrl+K elsewhere.',
    shape: 'triangle',
    tone: 'red',
    lead: 'Turn a shortcut into the label people expect on their platform: symbols without separators on macOS, names joined with + elsewhere, one entry per keycap if you draw them yourself.',
    when: 'Shortcuts are shown anywhere: menus, tooltips, buttons, help screens, onboarding, documentation inside the app.',
    handles:
      'ControlOrMeta per platform, Apple’s modifier order, arrows and punctuation as characters, wildcards as ranges, and your own names for keys.',
    cost: ['≈ 0.8 kB', 'shortcutter/format'],
    demo: 'labels',
    code: {
      ts: `import { formatKeys, formatShortcut } from 'shortcutter/format';

// '⇧⌘K' on macOS, 'Ctrl+Shift+K' elsewhere
formatShortcut('ControlOrMeta+Shift+K');

// ['⇧', '⌘', 'K'] on macOS: one label per <kbd>
formatKeys('ControlOrMeta+Shift+K');

formatShortcut('Shift+Arrow*'); // '⇧←↑→↓'
formatShortcut('Digit*'); // '0–9'

// Your own names: 'Win+K' outside macOS
formatShortcut('Meta+K', { labels: { meta: 'Win' } });`,
      react: `import { formatKeys } from 'shortcutter/format';

function Keys({ shortcut }: { shortcut: string }) {
  return formatKeys(shortcut).map((label) => (
    <kbd key={label}>{label}</kbd>
  ));
}

function SearchButton() {
  return (
    <button>
      Search <Keys shortcut="ControlOrMeta+K" />
    </button>
  );
}`,
      vue: `<script setup lang="ts">
import { formatKeys } from 'shortcutter/format';

defineProps<{ shortcut: string }>();
</script>

<template>
  <kbd v-for="label in formatKeys(shortcut)" :key="label">
    {{ label }}
  </kbd>
</template>`,
      svelte: `<script>
  import { formatKeys } from 'shortcutter/format';

  let { shortcut } = $props();
</script>

{#each formatKeys(shortcut) as label (label)}
  <kbd>{label}</kbd>
{/each}`,
      solid: `import { formatKeys } from 'shortcutter/format';
import { For } from 'solid-js';

function Keys(props: { shortcut: string }) {
  return (
    <For each={formatKeys(props.shortcut)}>
      {(label) => <kbd>{label}</kbd>}
    </For>
  );
}`,
    },
    api: [
      ['formatShortcut()', `${API}/format/functions/formatshortcut/`],
      ['formatKeys()', `${API}/format/functions/formatkeys/`],
      ['FormatOptions', `${API}/format/type-aliases/formatoptions/`],
      ['getLayoutLabels()', `${API}/format/functions/getlayoutlabels/`],
      ['resolve()', method('resolve')],
      ['shortcuts()', method('shortcuts')],
      ['mac', created('mac')],
    ],
    guides: [
      [
        'Labels that match the keyboard',
        '/docs/guides/keyboard-layouts/#labels-that-match-the-keyboard',
      ],
      ['Show what is available', '/docs/guides/apps/#show-what-is-available'],
      ['A help screen in React', '/docs/frameworks/react/#a-help-screen'],
      ['Server rendering', '/docs/guides/websites/#server-rendering'],
      ['Keyboard layouts', '/docs/guides/keyboard-layouts/'],
    ],
    comingFrom: { kind: 'support', feature: 'keyLabels' },
    examples: ['Design tool', 'Settings'],
    related: ['help-screens', 'keyboard-layouts', 'wildcards', 'shortcut-recorder'],
  },
  {
    slug: 'rebindable-keys',
    name: 'Rebindable keys',
    line: 'Users change shortcuts; you save JSON.',
    shape: 'square',
    tone: 'yellow',
    lead: 'Declare commands as data, let people change their keys, and keep only what they changed as plain JSON. New defaults still reach users who never touched a command.',
    when: 'Power users, accessibility (WCAG 2.1.4 asks for a way to turn off or remap single-key shortcuts), apps used all day, or keys that clash with a tool people already use.',
    handles:
      'Defaults and overrides, disabling and resetting, conflicts, keys the browser keeps, and a list of commands for the settings screen.',
    cost: ['≈ 1.1 kB', 'shortcutter/keymap'],
    demo: 'rebind',
    code: {
      ts: `import { createKeymap } from 'shortcutter/keymap';

const saved = localStorage.getItem('shortcuts') ?? '{}';

const keymap = createKeymap(
  shortcutter,
  {
    save: {
      keys: 'ControlOrMeta+S',
      description: 'Save',
      run: save,
    },
    palette: {
      keys: 'ControlOrMeta+K',
      description: 'Command palette',
      run: openPalette,
    },
  },
  { overrides: JSON.parse(saved) },
);

keymap.remap('palette', 'ControlOrMeta+P');
keymap.disable('save');

// {"save":[],"palette":["ControlOrMeta+P"]}
const changes = JSON.stringify(keymap.overrides());
localStorage.setItem('shortcuts', changes);`,
      react: `import { useKeymap } from '@shortcutter/react';
import { formatShortcut } from 'shortcutter/format';

const label = (keys: string[]) =>
  keys.map((k) => formatShortcut(k)).join(', ') || 'off';

function Settings() {
  // Re-renders after remap(), disable() and reset().
  const commands = useKeymap(keymap);

  return commands.map((c) => (
    <p key={c.id}>
      {c.description}: {label(c.keys)}
      {c.customized && (
        <button onClick={() => keymap.reset(c.id)}>
          Reset
        </button>
      )}
    </p>
  ));
}`,
      vue: `<script setup lang="ts">
import { useKeymap } from '@shortcutter/vue';
import { formatShortcut } from 'shortcutter/format';

const commands = useKeymap(keymap);
const label = (keys: string[]) =>
  keys.map((k) => formatShortcut(k)).join(', ') || 'off';
</script>

<template>
  <p v-for="c in commands" :key="c.id">
    {{ c.description }}: {{ label(c.keys) }}
    <button v-if="c.customized" @click="keymap.reset(c.id)">
      Reset
    </button>
  </p>
</template>`,
      svelte: `<script>
  import { useKeymap } from '@shortcutter/svelte';
  import { formatShortcut } from 'shortcutter/format';

  const commands = useKeymap(keymap);
  const label = (keys) =>
    keys.map((k) => formatShortcut(k)).join(', ') || 'off';
</script>

{#each commands.current as c (c.id)}
  <p>
    {c.description}: {label(c.keys)}
    {#if c.customized}
      <button onclick={() => keymap.reset(c.id)}>Reset</button>
    {/if}
  </p>
{/each}`,
      solid: `import { createKeymapCommands } from '@shortcutter/solid';
import { formatShortcut } from 'shortcutter/format';
import { For, Show } from 'solid-js';

const label = (keys: string[]) =>
  keys.map((k) => formatShortcut(k)).join(', ') || 'off';

function Settings() {
  const commands = createKeymapCommands(keymap);

  return (
    <For each={commands()}>
      {(c) => (
        <p>
          {c.description}: {label(c.keys)}
          <Show when={c.customized}>
            <button onClick={() => keymap.reset(c.id)}>
              Reset
            </button>
          </Show>
        </p>
      )}
    </For>
  );
}`,
    },
    api: [
      ['createKeymap()', `${API}/keymap/functions/createkeymap/`],
      ['keymap.remap()', `${API}/keymap/type-aliases/keymap/#remap`],
      ['keymap.overrides()', `${API}/keymap/type-aliases/keymap/#overrides`],
      ['keymap.reset()', `${API}/keymap/type-aliases/keymap/#reset`],
      ['keymap.disable()', `${API}/keymap/type-aliases/keymap/#disable`],
      ['keymap.commands()', `${API}/keymap/type-aliases/keymap/#commands`],
      ['useKeymap()', react('useKeymap')],
    ],
    guides: [
      ['Declare commands', '/docs/guides/customizable-shortcuts/#declare-commands'],
      ['Let users change them', '/docs/guides/customizable-shortcuts/#let-users-change-them'],
      ['Save and restore', '/docs/guides/customizable-shortcuts/#save-and-restore'],
      ['The settings screen', '/docs/guides/customizable-shortcuts/#the-settings-screen'],
      ['WCAG 2.1.4: turn off and remap', '/docs/guides/accessibility/#turn-off-and-remap-a-keymap'],
    ],
    comingFrom: { kind: 'support', feature: 'overrides' },
    examples: ['Settings'],
    related: ['conflict-checks', 'shortcut-recorder', 'help-screens', 'key-labels'],
  },
  {
    slug: 'conflict-checks',
    name: 'Conflict checks',
    line: 'Know a combination is taken before it is.',
    shape: 'bar',
    tone: 'red',
    lead: 'Ask whether a combination is already used, in the same context or in contexts that are active together, and which keys the browser or the operating system keep for themselves.',
    when: 'People pick their own keys, plugins add shortcuts, or two parts of an app are built by different teams.',
    handles:
      'Exact keys, wildcards that cover them, shortcuts registered outside the keymap, contexts you declare as overlapping, and reserved keys such as ⌘W.',
    cost: ['≈ 1.1 kB', 'shortcutter/keymap'],
    demo: 'conflicts',
    code: {
      ts: `import {
  createKeymap,
  KeymapConflictError,
} from 'shortcutter/keymap';

const keymap = createKeymap(shortcutter, commands, {
  // 'global' is active next to every other context.
  overlaps: (a, b) =>
    a === b || a === 'global' || b === 'global',
});

// [{ shortcut, context, command?, description? }]
keymap.conflicts('ControlOrMeta+K', { context: 'editor' });

keymap.reserved('ControlOrMeta+W'); // 'Closes the tab'

try {
  keymap.remap('palette', 'ControlOrMeta+S');
} catch (error) {
  if (error instanceof KeymapConflictError) {
    showTaken(error.conflicts);
  }
}`,
      react: `import { useRecorder } from '@shortcutter/react';
import { KeymapConflictError } from 'shortcutter/keymap';
import { useState } from 'react';

function Rebind() {
  const recorder = useRecorder();
  const [error, setError] = useState('');

  async function change() {
    const shortcut = await recorder.start();

    if (!shortcut) return;
    const kept = keymap.reserved(shortcut);

    if (kept) {
      setError(\`Taken by the browser: \${kept}\`);
      return;
    }
    try {
      keymap.remap('palette', shortcut);
      setError('');
    } catch (e) {
      if (e instanceof KeymapConflictError) setError(e.message);
    }
  }

  return (
    <>
      <button onClick={change}>Change</button>
      {error && <p role="alert">{error}</p>}
    </>
  );
}`,
      vue: `<script setup lang="ts">
import { useRecorder } from '@shortcutter/vue';
import { KeymapConflictError } from 'shortcutter/keymap';
import { ref } from 'vue';

const recorder = useRecorder();
const error = ref('');

async function change() {
  const shortcut = await recorder.start();

  if (!shortcut) return;
  const kept = keymap.reserved(shortcut);

  if (kept) {
    error.value = \`Taken by the browser: \${kept}\`;
    return;
  }
  try {
    keymap.remap('palette', shortcut);
    error.value = '';
  } catch (e) {
    if (e instanceof KeymapConflictError) {
      error.value = e.message;
    }
  }
}
</script>

<template>
  <button @click="change">Change</button>
  <p v-if="error" role="alert">{{ error }}</p>
</template>`,
      svelte: `<script>
  import { useRecorder } from '@shortcutter/svelte';
  import { KeymapConflictError } from 'shortcutter/keymap';

  const recorder = useRecorder();
  let error = $state('');

  async function change() {
    const shortcut = await recorder.start();

    if (!shortcut) return;
    const kept = keymap.reserved(shortcut);

    if (kept) {
      error = \`Taken by the browser: \${kept}\`;
      return;
    }
    try {
      keymap.remap('palette', shortcut);
      error = '';
    } catch (e) {
      if (e instanceof KeymapConflictError) error = e.message;
    }
  }
</script>

<button onclick={change}>Change</button>
{#if error}<p role="alert">{error}</p>{/if}`,
      solid: `import { createRecorder } from '@shortcutter/solid';
import { KeymapConflictError } from 'shortcutter/keymap';
import { createSignal, Show } from 'solid-js';

function Rebind() {
  const recorder = createRecorder();
  const [error, setError] = createSignal('');

  async function change() {
    const shortcut = await recorder.start();

    if (!shortcut) return;
    const kept = keymap.reserved(shortcut);

    if (kept) {
      setError(\`Taken by the browser: \${kept}\`);
      return;
    }
    try {
      keymap.remap('palette', shortcut);
      setError('');
    } catch (e) {
      if (e instanceof KeymapConflictError) setError(e.message);
    }
  }

  return (
    <>
      <button onClick={change}>Change</button>
      <Show when={error()}>
        <p role="alert">{error()}</p>
      </Show>
    </>
  );
}`,
    },
    api: [
      ['keymap.conflicts()', `${API}/keymap/type-aliases/keymap/#conflicts`],
      ['keymap.reserved()', `${API}/keymap/type-aliases/keymap/#reserved`],
      ['KeymapConflictError', `${API}/keymap/classes/keymapconflicterror/`],
      ['KeymapConflict', `${API}/keymap/type-aliases/keymapconflict/`],
      ['options.overlaps', `${API}/keymap/type-aliases/keymapoptions/`],
      ['keymap.remap()', `${API}/keymap/type-aliases/keymap/#remap`],
      ['useRecorder()', react('useRecorder')],
    ],
    guides: [
      [
        'Contexts that are active together',
        '/docs/guides/customizable-shortcuts/#contexts-that-are-active-together',
      ],
      ['Let users change them', '/docs/guides/customizable-shortcuts/#let-users-change-them'],
      ['The settings screen', '/docs/guides/customizable-shortcuts/#the-settings-screen'],
      ['A settings screen in React', '/docs/frameworks/react/#a-settings-screen'],
      ['Contexts', '/features/contexts/'],
    ],
    comingFrom: { kind: 'support', feature: 'conflicts' },
    examples: ['Settings'],
    related: ['rebindable-keys', 'shortcut-recorder', 'contexts', 'wildcards'],
  },
  {
    slug: 'shortcut-recorder',
    name: 'Shortcut recorder',
    line: 'Press keys, get a shortcut string.',
    shape: 'circle',
    tone: 'yellow',
    lead: 'Capture the combination someone presses and get it back as a shortcut string, written the way you would write it yourself. While recording, the page’s own shortcuts are paused.',
    when: 'A settings screen, a "press the new key" field, onboarding that asks for a key, or a game’s controls menu.',
    handles:
      'ControlOrMeta for the platform’s main modifier, Escape to cancel, keys shown live while held, and shortcuts that stay paused until every key is released.',
    cost: ['≈ 0.5 kB', 'shortcutter/record'],
    demo: 'recorder',
    code: {
      ts: `import { recordShortcut } from 'shortcutter/record';

const shortcut = await recordShortcut(shortcutter, {
  onKeys: (keys) => showHeld(keys), // live, while keys are held
});
// 'ControlOrMeta+Shift+P', or null when Escape cancelled it`,
      react: `import { useRecorder } from '@shortcutter/react';
import { formatKeys } from 'shortcutter/format';

type Props = { onRecord: (shortcut: string) => void };

function RecordButton({ onRecord }: Props) {
  const recorder = useRecorder();
  const held = formatKeys(recorder.keys).join(' ');

  async function record() {
    const shortcut = await recorder.start(); // null: cancelled

    if (shortcut) onRecord(shortcut);
  }

  return (
    <button onClick={record}>
      {recorder.recording ? held || 'Press keys…' : 'Record'}
    </button>
  );
}`,
      vue: `<script setup lang="ts">
import { useRecorder } from '@shortcutter/vue';
import { formatKeys } from 'shortcutter/format';
import { computed } from 'vue';

const emit = defineEmits<{ record: [shortcut: string] }>();
// Refs, destructured so the template unwraps them.
const { recording, keys, start } = useRecorder();
const held = computed(() => formatKeys(keys.value).join(' '));

async function record() {
  const shortcut = await start(); // null: cancelled

  if (shortcut) emit('record', shortcut);
}
</script>

<template>
  <button @click="record">
    {{ recording ? held || 'Press keys…' : 'Record' }}
  </button>
</template>`,
      svelte: `<script>
  import { useRecorder } from '@shortcutter/svelte';
  import { formatKeys } from 'shortcutter/format';

  let { onrecord } = $props();
  const recorder = useRecorder();
  const held = $derived(formatKeys(recorder.keys).join(' '));

  async function record() {
    const shortcut = await recorder.start(); // null: cancelled

    if (shortcut) onrecord(shortcut);
  }
</script>

<button onclick={record}>
  {recorder.recording ? held || 'Press keys…' : 'Record'}
</button>`,
      solid: `import { createRecorder } from '@shortcutter/solid';
import { formatKeys } from 'shortcutter/format';

type Props = { onRecord: (shortcut: string) => void };

function RecordButton(props: Props) {
  const recorder = createRecorder();
  // Accessors: call them, inside JSX or a function.
  const label = () =>
    recorder.recording()
      ? formatKeys(recorder.keys()).join(' ') || 'Press keys…'
      : 'Record';

  async function record() {
    const shortcut = await recorder.start(); // null: cancelled

    if (shortcut) props.onRecord(shortcut);
  }

  return (
    <button onClick={record}>{label()}</button>
  );
}`,
    },
    api: [
      ['recordShortcut()', `${API}/record/functions/recordshortcut/`],
      ['RecordOptions', `${API}/record/type-aliases/recordoptions/`],
      ['RECORDING_CONTEXT', `${API}/record/variables/recording_context/`],
      ['keymap.remap()', `${API}/keymap/type-aliases/keymap/#remap`],
      ['formatKeys()', `${API}/format/functions/formatkeys/`],
      ['subscribe()', method('subscribe')],
      ['useRecorder()', react('useRecorder')],
    ],
    guides: [
      ['Let users change them', '/docs/guides/customizable-shortcuts/#let-users-change-them'],
      ['The settings screen', '/docs/guides/customizable-shortcuts/#the-settings-screen'],
      ['A settings screen in React', '/docs/frameworks/react/#a-settings-screen'],
      ['A settings screen in Vue', '/docs/frameworks/vue/#a-settings-screen'],
      ['A settings screen in Solid', '/docs/frameworks/solid/#a-settings-screen'],
    ],
    comingFrom: { kind: 'support', feature: 'recorder' },
    examples: ['Settings'],
    related: ['rebindable-keys', 'conflict-checks', 'key-labels', 'pressed-keys'],
  },
  {
    slug: 'pressed-keys',
    name: 'Pressed keys',
    line: 'What is held right now, for games.',
    shape: 'square',
    tone: 'red',
    lead: 'Ask which keys are held at any moment, or be told every time that changes. Keys combine freely, which is what movement, chords on a piano roll and key visualizers need.',
    when: 'A game loop reads WASD and Shift, a key visualizer shows what is held, a canvas tool changes while a modifier is down.',
    handles:
      'Keys pressed in any combination, modifiers from the event’s own flags, and everything released on blur, a hidden tab or leaving the page.',
    cost: ['0 B', 'in the core'],
    demo: 'pressed',
    code: {
      ts: `// In a game loop: read what is held, every frame.
function frame() {
  const left = shortcutter.isPressed('A');
  const right = shortcutter.isPressed('D');
  const speed = shortcutter.isPressed('Shift') ? 2 : 1;

  player.x += (Number(right) - Number(left)) * speed;
  requestAnimationFrame(frame);
}

// Or on every change, with the sorted list:
shortcutter.subscribe((held) => render(held)); // ['a', 'shift']`,
      react: `import { usePressedKeys } from '@shortcutter/react';

// Re-renders whenever the held keys change.
function HeldKeys() {
  const pressed = usePressedKeys(); // ['a', 'shift']

  return <p>Held: {pressed.join(' + ') || 'nothing'}</p>;
}`,
      vue: `<script setup lang="ts">
import { usePressedKeys } from '@shortcutter/vue';

const pressed = usePressedKeys(); // a read-only ref
</script>

<template>
  <p>Held: {{ pressed.join(' + ') || 'nothing' }}</p>
</template>`,
      svelte: `<script>
  import { usePressedKeys } from '@shortcutter/svelte';

  const pressed = usePressedKeys(); // reactive .current
</script>

<p>Held: {pressed.current.join(' + ') || 'nothing'}</p>`,
      solid: `import { createPressedKeys } from '@shortcutter/solid';

function HeldKeys() {
  const pressed = createPressedKeys(); // an accessor

  return <p>Held: {pressed().join(' + ') || 'nothing'}</p>;
}`,
    },
    api: [
      ['isPressed()', method('isPressed')],
      ['pressed()', method('pressed')],
      ['subscribe()', method('subscribe')],
      ['KeysListener', `${API}/type-aliases/keyslistener/`],
      ['observe()', method('observe')],
      ['match', created('match')],
      ['usePressedKeys()', react('usePressedKeys')],
    ],
    guides: [
      ['Read held keys in the game loop', '/docs/guides/games/#read-held-keys-in-the-game-loop'],
      ['Or react to changes', '/docs/guides/games/#or-react-to-changes'],
      ['Held keys in React', '/docs/frameworks/react/#held-keys'],
      ['Every keyboard layout', '/docs/guides/games/#every-keyboard-layout'],
      ['No stuck keys', '/docs/guides/games/#no-stuck-keys'],
    ],
    comingFrom: { kind: 'support', feature: 'heldKeys' },
    examples: ['Game', 'Design tool'],
    related: ['no-stuck-keys', 'key-phases', 'keyboard-layouts', 'wildcards'],
  },
  {
    slug: 'keyboard-layouts',
    name: 'Keyboard layouts',
    line: 'Physical keys or printed letters.',
    shape: 'bar',
    tone: 'cobalt',
    lead: 'Shortcuts match the physical key by default, so WASD stays in place on AZERTY. With printed letters, Control+Z follows the key labelled Z, like the browser’s undo.',
    when: 'Your users type on QWERTZ, AZERTY, Dvorak, Cyrillic or Greek layouts, which is most of the world.',
    handles:
      'Position-based controls, mnemonic letters, AltGr characters that are not shortcuts, and labels that name the key the user actually sees.',
    cost: ['0 B', 'in the core; labels from shortcutter/format'],
    demo: 'layouts',
    code: {
      ts: `// Games: the physical key, in the same place on every layout
// (the default). On AZERTY, W is the key labelled Z.
const game = createShortcutter();
game.listen('W', moveForward);

// Apps: letters follow the printed letter, like the
// browser's own Ctrl+Z.
const app = createShortcutter({ match: 'key' });
app.listen('ControlOrMeta+Z', undo);`,
      react: `import { ShortcutterProvider } from '@shortcutter/react';
import { createShortcutter } from 'shortcutter';

const shortcutter = createShortcutter({ match: 'key' });

export function Root() {
  return (
    <ShortcutterProvider shortcutter={shortcutter}>
      <App />
    </ShortcutterProvider>
  );
}`,
      vue: `// main.ts
import { shortcutterKey } from '@shortcutter/vue';
import { createShortcutter } from 'shortcutter';

const shortcutter = createShortcutter({ match: 'key' });

app.provide(shortcutterKey, shortcutter);`,
      svelte: `<!-- +layout.svelte -->
<script>
  import { setShortcutter } from '@shortcutter/svelte';
  import { createShortcutter } from 'shortcutter';

  setShortcutter(createShortcutter({ match: 'key' }));
</script>`,
      solid: `import { ShortcutterContext } from '@shortcutter/solid';
import { createShortcutter } from 'shortcutter';

const shortcutter = createShortcutter({ match: 'key' });

function Root() {
  return (
    <ShortcutterContext.Provider value={shortcutter}>
      <App />
    </ShortcutterContext.Provider>
  );
}`,
    },
    api: [
      ['match', created('match')],
      ['createShortcutter()', `${API}/functions/createshortcutter/`],
      ['getLayoutLabels()', `${API}/format/functions/getlayoutlabels/`],
      ['formatShortcut()', `${API}/format/functions/formatshortcut/`],
      ['KeyName', `${API}/type-aliases/keyname/`],
      ['isPressed()', method('isPressed')],
      ['ShortcutterProvider', react('ShortcutterProvider')],
    ],
    guides: [
      [
        'Physical keys or printed letters',
        '/docs/guides/keyboard-layouts/#physical-keys-or-printed-letters',
      ],
      ["What match: 'key' does", '/docs/guides/keyboard-layouts/#what-match-key-does-exactly'],
      ['AltGr', '/docs/guides/keyboard-layouts/#altgr'],
      ['Characters that move: ?, /, -', '/docs/guides/keyboard-layouts/#characters-that-move----'],
      ['Every keyboard layout in games', '/docs/guides/games/#every-keyboard-layout'],
    ],
    comingFrom: { kind: 'layouts' },
    examples: ['Game', 'Design tool', 'Inbox', 'Settings'],
    related: ['key-labels', 'pressed-keys', 'type-safe-strings', 'shortcut-recorder'],
  },
  {
    slug: 'type-safe-strings',
    name: 'Type-safe strings',
    line: "'Ctlr+K' is a compile error.",
    shape: 'triangle',
    tone: 'ink',
    lead: 'In TypeScript, a shortcut written as a string literal is checked when it compiles. A typo, a key from another library or a character instead of a key name is an error that names the key.',
    when: 'Always, in TypeScript. Shortcuts are strings, and a wrong string otherwise fails silently: nothing fires and nothing says why.',
    handles:
      'Every key name and alias, modifiers in any order, wildcards, sequences, and your own functions that take shortcuts. At runtime, characters and other libraries’ names throw too.',
    cost: ['0 B', 'types only'],
    demo: 'types',
    code: {
      ts: `import type { ShortcutString } from 'shortcutter';

// Unknown key "Ctlr" in shortcut "Ctlr+K". Use KeyboardEvent
// .code names such as "KeyK", "Digit1", "Slash" or "ArrowUp".
shortcutter.listen('Ctlr+K', save);

// Unknown key "/" … (the key is called Slash)
shortcutter.listen('Control+/', help);

// Unknown key "Mod" … (write ControlOrMeta)
shortcutter.listen('Mod+K', open);

// Your own functions check their callers' shortcuts too.
function bind<S extends string>(
  shortcut: ShortcutString<S>,
  run: () => void,
) {
  shortcutter.listen(shortcut, run);
}`,
      react: `import { useShortcut } from '@shortcutter/react';

// error: Unknown key "Ctlr" in shortcut "Ctlr+K". …
useShortcut('Ctlr+K', save);
useShortcut('Control+Slash', toggleComments); // ok`,
      vue: `import { useShortcut } from '@shortcutter/vue';

// error: Unknown key "Ctlr" in shortcut "Ctlr+K". …
useShortcut('Ctlr+K', save);
useShortcut('Control+Slash', toggleComments); // ok`,
      svelte: `<script lang="ts">
  import { useShortcut } from '@shortcutter/svelte';

  // error: Unknown key "Ctlr" in shortcut "Ctlr+K". …
  useShortcut('Ctlr+K', save);
  useShortcut('Control+Slash', toggleComments); // ok
</script>`,
      solid: `import { createShortcut } from '@shortcutter/solid';

// error: Unknown key "Ctlr" in shortcut "Ctlr+K". …
createShortcut('Ctlr+K', save);
createShortcut('Control+Slash', toggleComments); // ok`,
    },
    api: [
      ['ShortcutString', `${API}/type-aliases/shortcutstring/`],
      ['SequenceString', `${API}/type-aliases/sequencestring/`],
      ['KeyName', `${API}/type-aliases/keyname/`],
      ['listen()', method('listen')],
      ['resolve()', method('resolve')],
      ['ShortcutHandler', `${API}/type-aliases/shortcuthandler/`],
      ['useShortcut()', react('useShortcut')],
    ],
    guides: [
      ['Your first shortcut', '/docs/#your-first-shortcut'],
      ['Key names when migrating', '/docs/migrate/#the-same-in-every-guide'],
      ['Use with AI', '/docs/ai/'],
      ['Keyboard layouts', '/docs/guides/keyboard-layouts/'],
      ['Getting started', '/docs/'],
    ],
    comingFrom: { kind: 'support', feature: 'typedStrings' },
    examples: ['Design tool', 'Inbox', 'Game', 'Settings'],
    related: ['keyboard-layouts', 'wildcards', 'sequences', 'key-labels'],
  },
  {
    slug: 'input-guard',
    name: 'Input guard',
    line: 'Quiet while people type.',
    shape: 'square',
    tone: 'ink',
    lead: 'Shortcuts stay quiet while someone types in a form field, contenteditable or an IME composition, so single keys are safe beside a search box. Those that should still work opt in.',
    when: 'A page has both single-key shortcuts and text fields: a search box, a comment field, an editor, a chat.',
    handles:
      'Form fields, rich-text editors, composing Japanese, Chinese or Korean text, and a per-shortcut opt-out for Escape in a search box or ⌘S in an editor.',
    cost: ['0 B', 'in the core'],
    demo: 'input',
    code: {
      ts: `// Ignored while typing (the default):
shortcutter.listen('K', nextItem);

// Works in fields too:
shortcutter.listen('Escape', closeSearch, {
  ignoreInputs: false,
});
shortcutter.listen('ControlOrMeta+S', save, {
  ignoreInputs: false,
  preventDefault: true,
});

// Or for a whole instance, such as one inside an editor:
const editor = createShortcutter({
  target: editorElement,
  ignoreInputs: false,
});`,
      react: `import { useShortcut } from '@shortcutter/react';

function Search() {
  // Not while typing: in the field, / types a slash.
  useShortcut('Slash', focusSearch, { preventDefault: true });
  // Also in the field:
  useShortcut('Escape', closeSearch, { ignoreInputs: false });
}`,
      vue: `<script setup lang="ts">
import { useShortcut } from '@shortcutter/vue';

// Not while typing: in the field, / types a slash.
useShortcut('Slash', focusSearch, { preventDefault: true });
// Also in the field:
useShortcut('Escape', closeSearch, { ignoreInputs: false });
</script>`,
      svelte: `<script>
  import { useShortcut } from '@shortcutter/svelte';

  // Not while typing: in the field, / types a slash.
  useShortcut('Slash', focusSearch, { preventDefault: true });
  // Also in the field:
  useShortcut('Escape', closeSearch, { ignoreInputs: false });
</script>`,
      solid: `import { createShortcut } from '@shortcutter/solid';

// Not while typing: in the field, / types a slash.
createShortcut('Slash', focusSearch, { preventDefault: true });
// Also in the field:
createShortcut('Escape', closeSearch, { ignoreInputs: false });`,
    },
    api: [
      ['options.ignoreInputs', option('ignoreInputs')],
      ['ignoreInputs (instance)', created('ignoreInputs')],
      ['target', created('target')],
      ['options.preventDefault', option('preventDefault')],
      ['listen()', method('listen')],
      ['observe()', method('observe')],
      ['useShortcut()', react('useShortcut')],
    ],
    guides: [
      ['Typing is safe by default', '/docs/guides/accessibility/#typing-is-safe-by-default'],
      ['Search on ⌘K and /', '/docs/guides/websites/#search-on-k-and-'],
      ['Close with Escape', '/docs/guides/websites/#close-with-escape'],
      ['Stopping propagation', '/docs/#stopping-propagation'],
      ['Tools in an editor', '/docs/guides/apps/#tools'],
    ],
    comingFrom: { kind: 'all' },
    examples: ['Inbox', 'Design tool', 'Settings'],
    related: ['contexts', 'sequences', 'help-screens', 'type-safe-strings'],
  },
  {
    slug: 'no-stuck-keys',
    name: 'No stuck keys',
    line: 'Released on blur, hide and alt-tab.',
    shape: 'circle',
    tone: 'red',
    lead: 'When the window loses focus, the tab is hidden or the page is left, the keyups happen somewhere else. shortcutter releases every key itself and fires up, so a player never keeps running and a held mode never stays on.',
    when: 'Anything that reacts to held keys or the up phase: games, hold-to-pan, push-to-talk, modifier hints.',
    handles:
      'Blur, hidden tabs, pagehide and the back/forward cache, modifiers released in another window, and macOS swallowing keyups while ⌘ is held.',
    cost: ['0 B', 'in the core'],
    demo: 'stuck',
    code: {
      ts: `shortcutter.listen(
  'Space',
  (_event, { phase }) => setPanning(phase === 'down'),
  { phases: ['down', 'up'] },
);
// Alt-tab while holding Space: 'up' still fires, with the
// blur event as its event, and panning stops.

// Held keys empty out too: [] after alt-tab.
shortcutter.subscribe((held) => player.move(held));`,
      react: `import { usePressedKeys } from '@shortcutter/react';

function Player() {
  // [] again after alt-tab, without a keyup.
  const pressed = usePressedKeys();
  const running = pressed.includes('w');

  return <p>{running ? 'Running' : 'Standing'}</p>;
}`,
      vue: `<script setup lang="ts">
import { usePressedKeys } from '@shortcutter/vue';
import { computed } from 'vue';

// [] again after alt-tab, without a keyup.
const pressed = usePressedKeys();
const running = computed(() => pressed.value.includes('w'));
</script>

<template>
  <p>{{ running ? 'Running' : 'Standing' }}</p>
</template>`,
      svelte: `<script>
  import { usePressedKeys } from '@shortcutter/svelte';

  // [] again after alt-tab, without a keyup.
  const pressed = usePressedKeys();
  const running = $derived(pressed.current.includes('w'));
</script>

<p>{running ? 'Running' : 'Standing'}</p>`,
      solid: `import { createPressedKeys } from '@shortcutter/solid';

function Player() {
  // [] again after alt-tab, without a keyup.
  const pressed = createPressedKeys();
  const running = () => pressed().includes('w');

  return <p>{running() ? 'Running' : 'Standing'}</p>;
}`,
    },
    api: [
      ['options.phases', option('phases')],
      ['subscribe()', method('subscribe')],
      ['pressed()', method('pressed')],
      ['ShortcutHandler', `${API}/type-aliases/shortcuthandler/`],
      ['destroy()', method('destroy')],
      ['signal', created('signal')],
      ['usePressedKeys()', react('usePressedKeys')],
    ],
    guides: [
      ['No stuck keys', '/docs/guides/games/#no-stuck-keys'],
      ['Hold for a temporary mode', '/docs/guides/apps/#hold-for-a-temporary-mode'],
      ['Phases', '/docs/#phases'],
      ['Read held keys in the game loop', '/docs/guides/games/#read-held-keys-in-the-game-loop'],
      ['Stuck keys in the migration guides', '/docs/migrate/'],
    ],
    comingFrom: { kind: 'alt-tab' },
    examples: ['Game', 'Design tool'],
    related: ['pressed-keys', 'key-phases', 'keyboard-layouts', 'ssr-safe'],
  },
  {
    slug: 'ssr-safe',
    name: 'SSR-safe',
    line: 'Imports on the server, listens in the browser.',
    shape: 'bar',
    tone: 'yellow',
    lead: 'Create a shortcutter anywhere: without a window nothing is attached and nothing throws. Adapters register shortcuts after mount, so server rendering and hydration stay clean.',
    when: 'Next.js, Nuxt, SvelteKit, SolidStart, Astro, Remix: any page rendered on the server first.',
    handles:
      'No window, document or navigator on the server, shortcuts registered after hydration, empty held keys during rendering, and labels that need the user’s platform.',
    cost: ['0 B', 'in the core'],
    demo: 'ssr',
    code: {
      ts: `// shortcuts.ts: safe to import in server code.
import { createShortcutter } from 'shortcutter';

// No window on the server: no listeners, no errors.
export const shortcutter = createShortcutter();

// Fine on the server too; it fires in the browser.
shortcutter.listen('ControlOrMeta+K', openPalette);`,
      react: `'use client';
import { useShortcut } from '@shortcutter/react';

// Registered in an effect, after hydration: nothing runs
// during server rendering.
export function Palette() {
  useShortcut('ControlOrMeta+K', open, {
    preventDefault: true,
  });
}`,
      vue: `<script setup lang="ts">
import { useShortcut } from '@shortcutter/vue';

// Registered in onMounted: nothing runs during Nuxt's
// server rendering.
useShortcut('ControlOrMeta+K', open, {
  preventDefault: true,
});
</script>`,
      svelte: `<script>
  import { useShortcut } from '@shortcutter/svelte';

  // Registered in onMount: nothing runs during SvelteKit's
  // server rendering.
  useShortcut('ControlOrMeta+K', open, {
    preventDefault: true,
  });
</script>`,
      solid: `import { createShortcut } from '@shortcutter/solid';

// Registered in an effect, which SolidStart's server
// rendering does not run.
createShortcut('ControlOrMeta+K', open, {
  preventDefault: true,
});`,
    },
    api: [
      ['createShortcutter()', `${API}/functions/createshortcutter/`],
      ['target', created('target')],
      ['mac', created('mac')],
      ['signal', created('signal')],
      ['destroy()', method('destroy')],
      ['usePressedKeys()', react('usePressedKeys')],
      ['useShortcut()', react('useShortcut')],
    ],
    guides: [
      ['Server rendering', '/docs/guides/websites/#server-rendering'],
      ['Server rendering in React', '/docs/frameworks/react/#server-rendering'],
      ['Server rendering in Vue', '/docs/frameworks/vue/#server-rendering'],
      ['Server rendering in Svelte', '/docs/frameworks/svelte/#server-rendering'],
      ['Server rendering in Solid', '/docs/frameworks/solid/#server-rendering'],
    ],
    comingFrom: { kind: 'all' },
    examples: [],
    related: ['tiny', 'key-labels', 'contexts', 'no-stuck-keys'],
  },
  {
    slug: 'tiny',
    name: 'Tiny, zero deps',
    line: '{size} gzipped for the core; extras on demand.',
    shape: 'triangle',
    tone: 'cobalt',
    lead: 'No dependencies, and a core of {size} gzipped. Sequences, labels, the recorder and the keymap are separate entries, so an app that only needs listen() ships only listen().',
    when: 'Every byte on the critical path counts: marketing pages, embeds, widgets, mobile, or a design system that should not weigh down every app using it.',
    handles:
      'Tree-shaking in every bundler, optional entries that cost nothing until imported, a <script> build for pages without a bundler ({script} gzipped), and adapters that only add their hooks.',
    cost: ['{size}', 'the core, bundled and gzipped'],
    demo: 'size',
    code: {
      ts: `// The core: listen(), contexts, wildcards, held keys.
import { createShortcutter } from 'shortcutter';

// Optional entries, bundled only if imported (gzipped):
// + about 0.6 kB
import { createSequences } from 'shortcutter/sequences';
// + about 0.8 kB
import { formatShortcut } from 'shortcutter/format';
// + about 0.5 kB
import { recordShortcut } from 'shortcutter/record';
// + about 1.1 kB
import { createKeymap } from 'shortcutter/keymap';`,
      react: `// Only the hooks you import are bundled:
// useShortcut alone adds about 0.2 kB to the core.
import { useShortcut } from '@shortcutter/react';`,
      vue: `// Only the composables you import are bundled.
import { useShortcut } from '@shortcutter/vue';`,
      svelte: `<script>
  // Only the helpers you import are bundled.
  import { useShortcut } from '@shortcutter/svelte';
</script>`,
      solid: `// Only the primitives you import are bundled.
import { createShortcut } from '@shortcutter/solid';`,
    },
    api: [
      ['createShortcutter()', `${API}/functions/createshortcutter/`],
      ['shortcutter/sequences', `${API}/sequences/functions/createsequences/`],
      ['shortcutter/format', `${API}/format/functions/formatshortcut/`],
      ['shortcutter/record', `${API}/record/functions/recordshortcut/`],
      ['shortcutter/keymap', `${API}/keymap/functions/createkeymap/`],
      ['Full API reference', '/docs/api/readme/'],
      ['React API', '/docs/frameworks/react/api/readme/'],
    ],
    guides: [
      ['Install', '/docs/#install'],
      ['Sizes next to other libraries', '/docs/migrate/'],
      ['Websites', '/docs/guides/websites/'],
      ['Server rendering', '/docs/guides/websites/#server-rendering'],
      ['Getting started', '/docs/'],
    ],
    comingFrom: { kind: 'size' },
    examples: ['Design tool', 'Inbox', 'Game', 'Settings'],
    related: ['ssr-safe', 'sequences', 'key-labels', 'rebindable-keys'],
  },
];

/** The SVG of each tile shape, in a 36 × 36 view box. */
export const SHAPES: Record<Shape, string> = {
  square: '<rect x="3" y="3" width="30" height="30"/>',
  circle: '<circle cx="18" cy="18" r="15"/>',
  triangle: '<polygon points="18,3 33,33 3,33"/>',
  bar: '<rect x="2" y="13" width="32" height="10"/>',
};

/** The optional entry a feature comes from and what it adds, or `undefined` for the core. */
export function optional(f: Feature): { entry: string; size: string } | undefined {
  return f.cost[1].startsWith('shortcutter/')
    ? { entry: f.cost[1], size: f.cost[0].replace('≈ ', '') }
    : undefined;
}

export function feature(slug: string): Feature {
  const found = FEATURES.find((f) => f.slug === slug);

  if (!found) throw new Error(`Unknown feature "${slug}" in src/data/features.ts`);
  return found;
}
