# @shortcutter/solid

Solid bindings for [`shortcutter`](https://www.shortcutter.dev/): keyboard shortcuts with contexts and key phases.

[Guide](https://www.shortcutter.dev/docs/frameworks/solid/) · [API reference](https://www.shortcutter.dev/docs/frameworks/solid/api/readme/) · [npm](https://www.npmjs.com/package/@shortcutter/solid) · [Core: `shortcutter`](https://github.com/mrpiotr-dev/shortcutter#readme)

```sh
pnpm add shortcutter @shortcutter/solid
```

```tsx
import { createShortcut } from '@shortcutter/solid';

const [open, setOpen] = createSignal(false);

createShortcut('ControlOrMeta+K', () => setOpen(true), { preventDefault: true });
createShortcut(
  'Escape',
  () => setOpen(false),
  () => ({ enabled: open() }),
);
```

- `createShortcut(shortcut, handler, options?)`: registered for the owner's lifetime; `shortcut` and `options` may be accessors.
- `useShortcutter()`: the instance, e.g. to switch contexts.
- `<ShortcutterContext.Provider value={instance}>`: use your own instance instead of the shared one on `window`.
- `createSequence(sequence, handler, options?)`: a key sequence such as `'G I'` (from `shortcutter/sequences`); accessors work as in `createShortcut`.
- `createPressedKeys()`: an accessor with the keys held right now, e.g. `['k', 'shift']`.

Sequence code is only bundled if you use it.

Shortcuts are registered only after mount, so nothing runs during server rendering. Literal shortcut strings are type-checked, so a typo such as `'Ctlr+K'` is a compile error.

## Learn more

- [Solid guide](https://www.shortcutter.dev/docs/frameworks/solid/): recipes for modals, help screens, server rendering and tests.
- [API reference](https://www.shortcutter.dev/docs/frameworks/solid/api/readme/) for every export of this package.
- The core concepts these options come from: [phases](https://www.shortcutter.dev/docs/#phases), [contexts](https://www.shortcutter.dev/docs/#contexts), [keyboard layouts](https://www.shortcutter.dev/docs/guides/keyboard-layouts/), [customizable shortcuts](https://www.shortcutter.dev/docs/guides/customizable-shortcuts/) and the [core API](https://www.shortcutter.dev/docs/api/readme/).
- Coming from another library? The [migration guides](https://www.shortcutter.dev/docs/migrate/) map its calls to shortcutter.

## Other frameworks

[`@shortcutter/react`](https://www.npmjs.com/package/@shortcutter/react) ([guide](https://www.shortcutter.dev/docs/frameworks/react/)) · [`@shortcutter/vue`](https://www.npmjs.com/package/@shortcutter/vue) ([guide](https://www.shortcutter.dev/docs/frameworks/vue/)) · [`@shortcutter/svelte`](https://www.npmjs.com/package/@shortcutter/svelte) ([guide](https://www.shortcutter.dev/docs/frameworks/svelte/)). Without a framework, use [`shortcutter`](https://www.npmjs.com/package/shortcutter) directly.

Shortcutter is free and MIT-licensed. If it helps you, consider [sponsoring it on GitHub](https://github.com/sponsors/mrpiotr-dev).

MIT © SLAVICTECH PIOTR LASZCZKOWSKI
