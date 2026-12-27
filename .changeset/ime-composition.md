---
'shortcutter': minor
'@shortcutter/react': minor
'@shortcutter/vue': minor
'@shortcutter/svelte': minor
'@shortcutter/solid': minor
---

Shortcuts and sequences never run on keys that compose IME text (Japanese, Chinese, Korean…), also with `ignoreInputs: false`. In a chat box with an `Enter` shortcut, the Enter that confirms a word used to send the message. This includes Safari, which reports that Enter after the composition has ended.
