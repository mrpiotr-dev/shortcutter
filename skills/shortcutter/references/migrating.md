# Migrating to shortcutter

Full guides with every call mapped: https://www.shortcutter.dev/docs/migrate/. Remove the old library in the same change, so two libraries do not handle the same keys.

## Everywhere

- Rename keys: `mod`/`$mod`/`Mod` → `ControlOrMeta`; `?` → `Shift+Slash`; punctuation by its code name (`Slash`, `Comma`, `Period`, …); `'a, b'` → two `listen()` calls.
- `return false` → `{ preventDefault: true }` and `event.stopPropagation()` in the handler.
- Handlers that relied on key repeat need `phases: ['down', 'press']`.
- Shortcuts that should work in inputs need `ignoreInputs: false` (shortcutter also skips contenteditable and IME composition).
- Registering the same shortcut twice in a context and phase throws; old libraries ran both.

## hotkeys-js, keymaster

| Before                                                       | After                                        |
| ------------------------------------------------------------ | -------------------------------------------- |
| `hotkeys('ctrl+k, command+k', fn)`, `key('⌘+k, ctrl+k', fn)` | `listen('ControlOrMeta+K', fn)`              |
| `hotkeys(keys, 'scope', fn)`                                 | `listen(shortcut, fn, { context: 'scope' })` |
| `setScope('issues')` (the `all` scope stays on)              | `contexts.activate('issues', 'default')`     |
| `{ keyup: true }`                                            | `{ phases: ['down', 'up'] }`                 |
| `hotkeys.isPressed('m')`, `key.shift`                        | `isPressed('M')`, `isPressed('Shift')`       |
| `hotkeys('*', fn)`                                           | `observe(fn)`                                |
| `hotkeys.filter = fn`, `key.filter = fn`                     | `ignoreInputs`                               |
| `unbind('a')`                                                | `unlisten('A')` or the remover               |

## react-hotkeys-hook

| Before                                            | After                                                      |
| ------------------------------------------------- | ---------------------------------------------------------- |
| `useHotkeys('mod+k', fn, opts, deps)`             | `useShortcut('ControlOrMeta+K', fn, opts)`: no deps        |
| `useHotkeys('g>i', fn)`                           | `useSequence('G I', fn)`                                   |
| `enableOnFormTags`, `enableOnContentEditable`     | `ignoreInputs: false`                                      |
| `scopes: 'x'` + `HotkeysProvider` / `enableScope` | `context: 'x'` + `useShortcutter().contexts.activate(...)` |
| `keyup: true`                                     | `phases: 'up'`                                             |
| `useKey: true`                                    | `createShortcutter({ match: 'key' })` in a provider        |
| the returned `ref`                                | an instance with `target: element` in a provider           |
| `useRecordHotkeys()`                              | `useRecorder()`                                            |

## @tanstack/hotkeys

| Before                                 | After                                                                               |
| -------------------------------------- | ----------------------------------------------------------------------------------- |
| `useHotkey('Mod+S', fn)`               | `useShortcut('ControlOrMeta+S', fn, { preventDefault: true, ignoreInputs: false })` |
| `useHotkey(['G', 'G'], fn)`            | `useSequence('G G', fn)`                                                            |
| `'[KeyW]'` (physical)                  | `'W'`: physical is the default                                                      |
| letters by printed key (default)       | `createShortcutter({ match: 'key' })`                                               |
| `eventType: 'keyup'`                   | `phases: 'up'`                                                                      |
| `requireReset: true`                   | the default (`'down'` fires once per press)                                         |
| `meta: { name }`                       | `description`                                                                       |
| `scope`, `exclusive`                   | `context`, `contexts.activate('dialog')`                                            |
| `defineAppHotkeys`, custom hotkeys     | `createKeymap(…, { overrides })`, `keymap.overrides()`                              |
| `useHeldKeys()`, `useHotkeyRecorder()` | `usePressedKeys()`, `useRecorder()`                                                 |

TanStack prevents defaults and stops propagation on every match and lets Mod chords through in inputs; shortcutter does none of these unless asked.

## tinykeys, mousetrap

| Before                                       | After                                                                            |
| -------------------------------------------- | -------------------------------------------------------------------------------- |
| `tinykeys(window, { '$mod+K': fn })`         | `listen('ControlOrMeta+K', fn)` per entry                                        |
| `'$mod+([0-9])'`                             | `'ControlOrMeta+Digit*'`                                                         |
| `'g i'`, `Mousetrap.bind('g i', fn)`         | `createSequences(shortcutter).listen('G I', fn)`                                 |
| `{ event: 'keyup' }`, `bind(k, fn, 'keyup')` | `{ phases: 'up' }`                                                               |
| `new Mousetrap(el)`, `tinykeys(el, …)`       | `createShortcutter({ target: el })`                                              |
| `bindGlobal` (plugin)                        | `ignoreInputs: false`                                                            |
| `Mousetrap.bind('?', fn)`                    | `listen('Shift+Slash', fn)`: the US position; add a letter too for other layouts |

## @github/hotkey

Keep `data-*` attributes (in shortcutter syntax) and register them with a small installer that calls `listen()`/`sequences.listen()` and clicks or focuses the element; `createShortcutter({ match: 'key' })` keeps typed-letter matching. See https://www.shortcutter.dev/docs/migrate/github-hotkey/.
