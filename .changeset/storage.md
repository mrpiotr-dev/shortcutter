---
'shortcutter': minor
'@shortcutter/react': minor
'@shortcutter/vue': minor
'@shortcutter/svelte': minor
'@shortcutter/solid': minor
---

New optional entry `shortcutter/storage` keeps a keymap's changes between visits. `persistKeymap(keymap, storage)` loads the saved overrides when the app starts, saves after every change and follows changes made in another tab. Storages for `localStorage` (synchronous, so saved shortcuts apply before the first key press), IndexedDB and your own server (`fromURL`: GET loads, PUT saves) are included, and any object with `load()` and `save()` works. Saved shortcuts that no longer apply are skipped and reported to `onError`; a change the user makes before a slow storage has loaded is kept on top of the saved ones. 1.09 kB gzipped with localStorage, 1.68 kB with every storage, and nothing for apps that do not import it.
