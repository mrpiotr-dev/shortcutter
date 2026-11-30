---
'shortcutter': patch
'@shortcutter/react': patch
'@shortcutter/vue': patch
'@shortcutter/svelte': patch
'@shortcutter/solid': patch
---

Fix: holding a key stays reliable. Both cases showed with hold-to-pan on Space, `listen('Space', pan, { phases: ['down', 'up'], preventDefault: true })`:

- `preventDefault` now covers key repeat. Once a combination's `down` ran a handler with `preventDefault`, its repeats are blocked too, also without a `press` handler. They used to reach the browser, so a held Space scrolled the page while panning.
- A combination another key interrupted comes back when that key is released. Holding Space, pressing Shift and releasing it again now fires `down` for Space a second time (and `up` once when Space is released), so panning resumes and Space stays blocked. Before, Space was still held but ran nothing, and its repeats scrolled the page. Only an interrupted combination comes back: lifting Control before K after Control+K starts nothing, and keys left that are all modifiers (⌘ after ⌘K) do not fire again.
