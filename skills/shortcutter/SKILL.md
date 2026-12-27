---
name: shortcutter
description: >-
  Use when adding, fixing or reviewing keyboard shortcuts in a web app with the shortcutter
  library (`shortcutter`, `@shortcutter/react`, `@shortcutter/vue`, `@shortcutter/svelte`,
  `@shortcutter/solid`): registering shortcuts, contexts for dialogs and panels, key phases (hold,
  repeat, release), sequences such as G then I, help screens, key labels, user-rebindable shortcuts
  with conflict checks, held keys for games, tests, or migrating from hotkeys-js,
  react-hotkeys-hook, @tanstack/hotkeys, tinykeys, mousetrap, keymaster or @github/hotkey.
---

# shortcutter

Tiny, dependency-free keyboard shortcuts for the browser. One instance listens on a target (by default `window`); every shortcut has a context, phases and an optional description. Docs: https://www.shortcutter.dev/docs/ (the whole site as one file: https://www.shortcutter.dev/llms-full.txt).

Read the installed type definitions for exact signatures: `node_modules/shortcutter/dist/index.d.ts` and the entries `sequences`, `format`, `record`, `keymap`, `storage`.

## Install

```sh
pnpm add shortcutter                       # any page
pnpm add shortcutter @shortcutter/react    # or /vue, /svelte, /solid
```

## Register shortcuts

Create **one** instance for the page and import it where shortcuts live (framework adapters share one for you).

```ts
import { createShortcutter } from 'shortcutter';

export const shortcutter = createShortcutter();

const remove = shortcutter.listen('ControlOrMeta+K', openPalette, {
  description: 'Open the command palette',
  preventDefault: true,
});
remove(); // listen() returns its own remover
```

The handler gets `(event, { phase, shortcut, pattern, context, description })`. `destroy()`, or aborting a `signal` passed to `createShortcutter`, removes everything.

## Key names

A shortcut is `+`-separated keys, case-insensitive, order free. Keys are named after `KeyboardEvent.code`.

| Write                                                                           | Not                                                  |
| ------------------------------------------------------------------------------- | ---------------------------------------------------- |
| `ControlOrMeta+K` (⌘ on macOS, Ctrl elsewhere)                                  | `mod+k`, `$mod+k`, `Mod+K`, `['command+k','ctrl+k']` |
| `Shift+Slash`                                                                   | `?`                                                  |
| `Slash`, `Comma`, `Period`, `Minus`, `Equal`, `Semicolon`, `Quote`, `Backquote` | `/` `,` `.` `-` `=` `;` `'` `` ` ``                  |
| `Space`, `Escape` (`Esc`), `Enter`, `ArrowUp` (`Up`)                            | `' '`, `esc` works too                               |
| `Digit*`, `Key*`, `Arrow*`, `F*`, `*` (wildcards)                               | regular expressions                                  |
| two `listen()` calls                                                            | `'a, b'` in one string                               |

- Aliases that work: `Ctrl`, `Cmd`, `Command`, `Option`, `Esc`, `Return`, `Del`, `Up`/`Down`/`Left`/`Right`.
- Keys match the **physical** key by default (games, WASD). `createShortcutter({ match: 'key' })` makes letters follow the printed letter, like the browser's own Ctrl+Z on AZERTY.
- **Unknown names:** TypeScript rejects them in a string literal, so write shortcuts as literals in `.ts`/`.tsx` files. At runtime `listen()` throws for characters (`?`, `/`, `$mod`) and for `mod`, `plus`, `super`, `win`, but a typo made of letters (`Ctlr`) registers silently and never fires.

## Defaults that surprise

- **Typing is safe:** shortcuts do not run while focus is in an input, textarea, select, contenteditable or during IME composition. Pass `ignoreInputs: false` to shortcuts that must work there (Escape in a search box, ⌘S in an editor, arrow keys in a combobox). Keys that compose IME text are skipped even then.
- **The browser's action stays:** `preventDefault` is off. Set `{ preventDefault: true }` per shortcut or on the instance. A handler's return value is ignored; there is no `stopPropagation` option: call `event.stopPropagation()` in the handler.
- **Holding fires once:** the default phase is `'down'`. Key repeat is the `'press'` phase (`phases: ['down', 'press']` for undo or arrow keys that should repeat). Release is `'up'`, which also fires when the window loses focus, the tab is hidden or the page is left, so nothing stays stuck.
- **Exact combinations:** a shortcut fires when exactly its keys are held. With Shift held, `W` does not fire (`Shift+W` does). Holding F and pressing J fires neither `F` nor `J` again, and ends `F` with an `'up'`.
- **One handler per shortcut, context and phase:** registering the same one twice throws. Use another context, `unlisten()`, or the remover.

## Contexts

Every shortcut belongs to a context, `'default'` unless given. Only active contexts run.

```ts
shortcutter.listen('Escape', closeDialog, { context: 'dialog', ignoreInputs: false });

const before = shortcutter.contexts.active();
shortcutter.contexts.activate('dialog'); // only the dialog's shortcuts run
shortcutter.contexts.activate('dialog', 'default'); // both run, dialog first
shortcutter.contexts.activate(...before); // restore on close
```

`activate()` **replaces** the whole list. A key that two active contexts share runs in **both**, in that order: activate one context alone (a dialog), or find shared keys with `keymap.conflicts()`. There is no `enable`/`disable` of a single context: compute the new list.

## Phases

```ts
shortcutter.listen('Space', (_event, { phase }) => setPanning(phase === 'down'), {
  phases: ['down', 'up'],
  preventDefault: true,
});
```

## Help screens and labels

Give shortcuts a `description`, then list them; labels come from the optional `shortcutter/format` entry.

```ts
import { formatShortcut } from 'shortcutter/format';

for (const { keys, description } of shortcutter.shortcuts({ active: true })) {
  addRow(formatShortcut(keys), description); // '⇧⌘K' on macOS, 'Ctrl+Shift+K' elsewhere
}
```

`watch(listener)` fires when shortcuts or active contexts change, for help screens that stay open.

## Sequences

```ts
import { createSequences } from 'shortcutter/sequences';

const sequences = createSequences(shortcutter, { timeout: 1000 });
sequences.listen('G I', goToInbox, { description: 'Go to the inbox' });
```

Steps are separated by spaces; each step is a shortcut. They respect contexts, the input guard and `preventDefault`.

## Held keys (games, visualizers)

Use held keys, not `listen()`, for movement and anything where keys combine freely:

```ts
const x = Number(shortcutter.isPressed('D')) - Number(shortcutter.isPressed('A'));
shortcutter.subscribe((held) => render(held)); // ['a', 'shift'] whenever it changes
```

`observe(listener)` sees every down, press and up of any combination, before handlers run (key loggers).

## Customizable shortcuts

Commands as data, the user's changes as JSON and saved between visits, conflict checks and a recorder: see [references/customizable-shortcuts.md](references/customizable-shortcuts.md).

## Frameworks

Adapters register after mount and remove on unmount: `useShortcut` (React, Vue, Svelte), `createShortcut` (Solid). See [references/frameworks.md](references/frameworks.md).

## Server rendering

Importing and creating an instance is safe on the server: without a `window` nothing is attached. Adapters register only after mount. Platform labels need the client: render them after hydration.

## Tests

See [references/testing.md](references/testing.md): give the instance its own `EventTarget` and dispatch events with `code` and modifier flags.

## Migrating from another library

See [references/migrating.md](references/migrating.md) for the renames per library, and https://www.shortcutter.dev/docs/migrate/ for full guides. Remove the old library in the same change.

## Accessibility

Single-character shortcuts (`K`, `Shift+Slash`) need a way to turn them off or remap them (WCAG 2.1.4): use the keymap, or put them in a context that is only active while the relevant widget has focus.
