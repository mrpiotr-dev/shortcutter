---
'shortcutter': minor
'@shortcutter/react': minor
'@shortcutter/vue': minor
'@shortcutter/svelte': minor
'@shortcutter/solid': minor
---

`listen()` takes `exact: false` for actions used while other keys are held, such as kicking or jumping while running: `listen('Space', jump, { exact: false })` fires with W, Shift or arrows held too, where the default, exact matching, sees `W+Space`. `down` runs when the last of its keys goes down, `press` on that key's repeats, `up` when one of its keys is released or every key is let go on blur. The adapters' hooks take the option too.
