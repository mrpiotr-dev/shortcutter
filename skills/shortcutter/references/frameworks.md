# Framework adapters

Install the adapter next to the core. Each registers a shortcut after mount, removes it on unmount, and uses a shared instance on `window` unless you provide one. Options are those of `listen()` (`description`, `context`, `phases`, `ignoreInputs`, `preventDefault`) plus `enabled`.

## React: `@shortcutter/react`

```tsx
import { useShortcut, useShortcutter, ShortcutterProvider } from '@shortcutter/react';

function Palette() {
  const [open, setOpen] = useState(false);

  // The latest handler is always called: no dependency array, no useCallback.
  useShortcut('ControlOrMeta+K', () => setOpen(true), { preventDefault: true });
  useShortcut('Escape', () => setOpen(false), { enabled: open, ignoreInputs: false });
}
```

- `useShortcutter()`: the instance, e.g. to switch contexts in a `useEffect`.
- `<ShortcutterProvider shortcutter={instance}>`: your own instance (another target, default context, `match: 'key'`). Create it once, outside the component or with `useState(() => createShortcutter())`.
- `useSequence('G I', fn)`, `usePressedKeys()`, `useShortcuts()`, `useKeymap(keymap)`, `useRecorder()`.

A modal with its own keys:

```tsx
function Modal({ onClose }: { onClose: () => void }) {
  const shortcutter = useShortcutter();

  useEffect(() => {
    const before = shortcutter.contexts.active();
    shortcutter.contexts.activate('modal');
    return () => shortcutter.contexts.activate(...before);
  }, [shortcutter]);

  useShortcut('Escape', onClose, { context: 'modal', ignoreInputs: false });
}
```

## Vue: `@shortcutter/vue`

```ts
import { useShortcut, useShortcutter, provideShortcutter } from '@shortcutter/vue';

const open = ref(false);
useShortcut('ControlOrMeta+K', () => (open.value = true), { preventDefault: true });
useShortcut(
  'Escape',
  () => (open.value = false),
  () => ({ enabled: open.value }),
);
```

The shortcut and the options may be refs or getters. `provideShortcutter(instance)` (or `app.provide(shortcutterKey, instance)`) supplies your own instance. Also `useSequence`, `usePressedKeys` (read-only ref), `useShortcuts`, `useKeymap`, `useRecorder`.

## Svelte 5: `@shortcutter/svelte`

```svelte
<script>
  import { shortcut, useShortcut } from '@shortcutter/svelte';

  let open = $state(false);
  useShortcut('ControlOrMeta+K', () => (open = true), { preventDefault: true });
</script>

{#if open}
  <dialog open {@attach shortcut('Escape', () => (open = false))}>…</dialog>
{/if}
```

`useShortcut` is called during component initialisation; the `shortcut` attachment lives as long as its element. `getShortcutter()` / `setShortcutter(instance)`. Also `useSequence` and the `sequence` attachment, `usePressedKeys()` (`{ current }`), `useShortcuts`, `useKeymap`, `useRecorder`.

## Solid: `@shortcutter/solid`

```tsx
import { createShortcut, useShortcutter, ShortcutterContext } from '@shortcutter/solid';

const [open, setOpen] = createSignal(false);
createShortcut('ControlOrMeta+K', () => setOpen(true), { preventDefault: true });
createShortcut(
  'Escape',
  () => setOpen(false),
  () => ({ enabled: open() }),
);
```

The shortcut and the options may be accessors. `<ShortcutterContext.Provider value={instance}>` supplies your own instance. Also `createSequence`, `createPressedKeys()` (accessor), `createShortcuts`, `createKeymapCommands`, `createRecorder`.

## Shortcuts for one element

To limit shortcuts to an element and its children, give that subtree its own instance with `createShortcutter({ target: element })` and provide it (React `ShortcutterProvider`, Vue `provideShortcutter`, Svelte `setShortcutter`, Solid `ShortcutterContext.Provider`). The element needs focus to receive keys (`tabindex="-1"` if it is not focusable).
