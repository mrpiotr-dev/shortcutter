/**
 * Demos that take keys of their own (Space, arrows, digits…) start only on "Try it here", so the
 * page keeps its usual keys until then. `takes` says which keys, on the call to action.
 */
export const KEY_DEMOS: Record<string, { takes: string; usesEscape?: boolean }> = {
  phases: { takes: 'Space and ↓' },
  sequences: { takes: 'C, then I, S or D' },
  wildcards: { takes: 'the digits and Shift with the arrows' },
  pressed: { takes: 'W, A, S, D and Shift' },
  input: { takes: 'K and Esc', usesEscape: true },
  stuck: { takes: 'Space' },
  rebind: { takes: 'the three commands’ keys' },
  conflicts: { takes: 'the three commands’ keys' },
};
