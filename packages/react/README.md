# @shortcutter/react

React bindings for [`shortcutter`](https://www.shortcutter.dev/): keyboard shortcuts with contexts and key phases.

[Guide](https://www.shortcutter.dev/docs/frameworks/react/) · [API reference](https://www.shortcutter.dev/docs/frameworks/react/api/readme/) · [npm](https://www.npmjs.com/package/@shortcutter/react) · [Core: `shortcutter`](https://github.com/mrpiotr-dev/shortcutter#readme)

```sh
pnpm add shortcutter @shortcutter/react
```

```tsx
import { useShortcut } from '@shortcutter/react';

function Palette() {
  const [open, setOpen] = useState(false);

  useShortcut('ControlOrMeta+K', () => setOpen(true), { preventDefault: true });
  useShortcut('Escape', () => setOpen(false), { enabled: open, ignoreInputs: false });
  // …
}
```

- `useShortcut(shortcut, handler, options?)`: registered while mounted; always calls the latest `handler`. Options: `context`, `phases`, `ignoreInputs`, `preventDefault`, `enabled`.
- `useShortcutter()`: the instance, e.g. to switch contexts.
- `<ShortcutterProvider shortcutter={createShortcutter(...)}>`: use your own instance instead of the shared one on `window`.
- `useSequence(sequence, handler, options?)`: a key sequence such as `'G I'` (from `shortcutter/sequences`), same options as `useShortcut`.
- `usePressedKeys()`: the keys held right now, e.g. `['k', 'shift']`; re-renders when they change (empty on the server).

Sequence code is only bundled if you use it.

Shortcuts are registered only after mount, so nothing runs during server rendering. Literal shortcut strings are type-checked, so a typo such as `'Ctlr+K'` is a compile error.

## Learn more

- [React guide](https://www.shortcutter.dev/docs/frameworks/react/): recipes for modals, help screens, server rendering and tests.
- [API reference](https://www.shortcutter.dev/docs/frameworks/react/api/readme/) for every export of this package.
- The core concepts these options come from: [phases](https://www.shortcutter.dev/docs/#phases), [contexts](https://www.shortcutter.dev/docs/#contexts), [keyboard layouts](https://www.shortcutter.dev/docs/guides/keyboard-layouts/), [customizable shortcuts](https://www.shortcutter.dev/docs/guides/customizable-shortcuts/) and the [core API](https://www.shortcutter.dev/docs/api/readme/).
- Coming from another library? The [migration guides](https://www.shortcutter.dev/docs/migrate/) map its calls to shortcutter.

## Other frameworks

[`@shortcutter/vue`](https://www.npmjs.com/package/@shortcutter/vue) ([guide](https://www.shortcutter.dev/docs/frameworks/vue/)) · [`@shortcutter/svelte`](https://www.npmjs.com/package/@shortcutter/svelte) ([guide](https://www.shortcutter.dev/docs/frameworks/svelte/)) · [`@shortcutter/solid`](https://www.npmjs.com/package/@shortcutter/solid) ([guide](https://www.shortcutter.dev/docs/frameworks/solid/)). Without a framework, use [`shortcutter`](https://www.npmjs.com/package/shortcutter) directly.

Shortcutter is free and MIT-licensed. If it helps you, consider [sponsoring it on GitHub](https://github.com/sponsors/mrpiotr-dev).

MIT © SLAVICTECH PIOTR LASZCZKOWSKI
