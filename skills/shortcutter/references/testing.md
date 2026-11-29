# Testing shortcuts

Give the instance its own target, so tests do not depend on `window` or the machine's platform, and dispatch real keyboard events with `code` and the modifier flags, as browsers do.

```ts
import { createShortcutter } from 'shortcutter';

const target = new EventTarget();
const shortcutter = createShortcutter({ target, mac: false }); // ControlOrMeta = Ctrl everywhere

const press = (code: string, init: KeyboardEventInit = {}) => {
  target.dispatchEvent(new KeyboardEvent('keydown', { code, ...init }));
  target.dispatchEvent(new KeyboardEvent('keyup', { code, ...init }));
};

const save = vi.fn();
shortcutter.listen('ControlOrMeta+S', save);

target.dispatchEvent(new KeyboardEvent('keydown', { code: 'ControlLeft', ctrlKey: true }));
press('KeyS', { ctrlKey: true });

expect(save).toHaveBeenCalledOnce();
```

- `code` is what matches (`KeyS`, `Digit1`, `ArrowUp`, `Slash`), not `key`. With `match: 'key'`, also set `key`.
- Set `ctrlKey`, `shiftKey`, `altKey`, `metaKey` on every event while the modifier is held: the library trusts these flags, so a missing flag releases the modifier.
- Events dispatched on an `EventTarget` have no element target, so the input guard does not apply; to test it, dispatch on an `<input>` inside a target element.
- In framework tests, provide the instance (React `ShortcutterProvider`, Vue `provideShortcutter`, Svelte `setShortcutter`, Solid `ShortcutterContext.Provider`) and wrap dispatches in the framework's `act()` when it has one.
- `shortcuts()` lists what is registered, with descriptions: a cheap assertion that a component registered what it should.
