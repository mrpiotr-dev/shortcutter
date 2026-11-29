# Customizable shortcuts

Two optional entries: `shortcutter/keymap` (commands as data, the user's changes, conflict checks) and `shortcutter/record` (capture a combination from the keyboard).

```ts
import { createKeymap, KeymapConflictError } from 'shortcutter/keymap';
import { recordShortcut } from 'shortcutter/record';

const keymap = createKeymap(
  shortcutter,
  {
    save: { keys: 'ControlOrMeta+S', description: 'Save', run: save, preventDefault: true },
    palette: { keys: 'ControlOrMeta+K', description: 'Command palette', run: openPalette },
    link: {
      keys: 'ControlOrMeta+K',
      description: 'Insert a link',
      run: insertLink,
      context: 'editor',
    },
  },
  { overrides: JSON.parse(localStorage.getItem('shortcuts') ?? '{}') },
);
```

- Command ids are a storage contract: renaming one drops users' changes for it.
- `keymap.overrides()` holds only what the user changed. Save that, not every effective shortcut, so users still get new defaults.
- `keymap.commands()` lists current and default keys per command for a settings screen; `keymap.keys(id)` for one.

## Rebinding

```ts
const shortcut = await recordShortcut(shortcutter); // e.g. 'ControlOrMeta+Shift+P', or null on Escape

if (shortcut) {
  const reserved = keymap.reserved(shortcut); // 'Closes the tab' for ControlOrMeta+W: pages never get it
  if (reserved) return showError(reserved);

  try {
    keymap.remap('palette', shortcut);
    localStorage.setItem('shortcuts', JSON.stringify(keymap.overrides()));
  } catch (error) {
    if (error instanceof KeymapConflictError) showError(error.conflicts); // who has it already
    else throw error;
  }
}

keymap.remap('palette', shortcut, { force: true }); // take the keys over instead
keymap.disable('palette'); // no keys
keymap.reset('palette'); // back to the default; reset() for all
```

While recording, the instance's shortcuts are paused, so pressing a combination in use does not run it.

## Conflicts across contexts

By default two commands conflict only in the same context. When contexts are active together, say so:

```ts
createKeymap(shortcutter, commands, {
  // 'global' is always active next to the others
  overlaps: (a, b) => a === b || a === 'global' || b === 'global',
});

keymap.conflicts('ControlOrMeta+K', { context: 'editor' }); // [{ shortcut, context, command?, description? }]
```

`conflicts()` also reports shortcuts registered with `listen()` outside the keymap, and wildcards that cover the keys.

## Frameworks

`useKeymap(keymap)` (React, Vue, Svelte) or `createKeymapCommands(keymap)` (Solid) keep a settings screen up to date; `useRecorder()` / `createRecorder()` wrap `recordShortcut` with the keys held while recording.
