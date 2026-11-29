---
'shortcutter': patch
'@shortcutter/react': patch
'@shortcutter/vue': patch
'@shortcutter/svelte': patch
'@shortcutter/solid': patch
---

`listen()`, `unlisten()`, `isPressed()` and `resolve()` throw for key names that could never fire: keys written as characters (`'?'`, `'Shift+/'`, `'$mod+K'`) and other libraries' names (`mod`, `plus`, `super`, `win`). These shortcuts used to register without an error in plain JavaScript and never match; TypeScript already rejected them. The error names the key and suggests the right kind of name: `Unknown key "?" in "?": use names like Slash or ControlOrMeta.`

Smaller: the `<script>` builds drop the `Symbol.toStringTag` marker, event listeners share one helper, and two error messages are shorter (`Shortcut "K" is already registered for "down" in the "default" context.`, `Unknown phase "x": use down, press or up.`).
