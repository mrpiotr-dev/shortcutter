---
'shortcutter': patch
'@shortcutter/react': patch
'@shortcutter/vue': patch
'@shortcutter/svelte': patch
'@shortcutter/solid': patch
---

Fix: a combination gets `press` and `up` only after its own `down`, and `up` only once. Holding F, pressing J, releasing J and then F used to fire `up` for F twice (when J joined, and again on release), and key repeat of F after releasing J fired `press` for it, although F was not pressed down again. When a lost keyup drops a modifier (for example Control released in another window), the combination that went down, such as `Control+K`, now gets its `up`, instead of a combination that never went down. `observe()` reports the same: every combination as `down`, `press`, `up`.
