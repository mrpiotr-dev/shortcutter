# @shortcutter/svelte

Svelte 5 bindings for [`shortcutter`](https://www.shortcutter.dev/): keyboard shortcuts with contexts and key phases.

[Guide](https://www.shortcutter.dev/docs/frameworks/svelte/) · [API reference](https://www.shortcutter.dev/docs/frameworks/svelte/api/readme/) · [npm](https://www.npmjs.com/package/@shortcutter/svelte) · [Core: `shortcutter`](https://github.com/mrpiotr-dev/shortcutter#readme)

```sh
pnpm add shortcutter @shortcutter/svelte
```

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

- `useShortcut(shortcut, handler, options?)`: call during component initialisation; registered while mounted.
- `shortcut(shortcut, handler, options?)`: attachment, registered while the element exists and again when its arguments change.
- `getShortcutter()` / `setShortcutter(instance)`: read or provide the instance (shared one on `window` by default).
- `useSequence(sequence, handler, options?)` and the `sequence(keys, handler, options?)` attachment: key sequences such as `'G I'` (from `shortcutter/sequences`).
- `usePressedKeys()`: `{ current }` with the keys held right now, e.g. `['k', 'shift']`, reactive when read.

Sequence code is only bundled if you use it.

Shortcuts are registered only after mount, so nothing runs during server rendering. Literal shortcut strings are type-checked, so a typo such as `'Ctlr+K'` is a compile error.

## Learn more

- [Svelte guide](https://www.shortcutter.dev/docs/frameworks/svelte/): recipes for modals, help screens, server rendering and tests.
- [API reference](https://www.shortcutter.dev/docs/frameworks/svelte/api/readme/) for every export of this package.
- The core concepts these options come from: [phases](https://www.shortcutter.dev/docs/#phases), [contexts](https://www.shortcutter.dev/docs/#contexts), [keyboard layouts](https://www.shortcutter.dev/docs/guides/keyboard-layouts/), [customizable shortcuts](https://www.shortcutter.dev/docs/guides/customizable-shortcuts/) and the [core API](https://www.shortcutter.dev/docs/api/readme/).
- Coming from another library? The [migration guides](https://www.shortcutter.dev/docs/migrate/) map its calls to shortcutter.

## Other frameworks

[`@shortcutter/react`](https://www.npmjs.com/package/@shortcutter/react) ([guide](https://www.shortcutter.dev/docs/frameworks/react/)) · [`@shortcutter/vue`](https://www.npmjs.com/package/@shortcutter/vue) ([guide](https://www.shortcutter.dev/docs/frameworks/vue/)) · [`@shortcutter/solid`](https://www.npmjs.com/package/@shortcutter/solid) ([guide](https://www.shortcutter.dev/docs/frameworks/solid/)). Without a framework, use [`shortcutter`](https://www.npmjs.com/package/shortcutter) directly.

Shortcutter is free and MIT-licensed. If it helps you, consider [sponsoring it on GitHub](https://github.com/sponsors/mrpiotr-dev).

MIT © SLAVICTECH PIOTR LASZCZKOWSKI
