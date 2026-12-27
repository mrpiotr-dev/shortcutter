import type { ShortcutString } from './shortcut-types';

/**
 * When a handler runs:
 * - `down`: every key of the shortcut became pressed;
 * - `press`: the shortcut is held and the system repeats the key;
 * - `up`: the shortcut stopped being pressed (a key was released, another key joined, or the page lost
 *   focus, was left or was hidden).
 *
 * A shortcut another key interrupted goes `down` again when that key is released while it is still
 * held (Space, Shift pressed and released: Space comes back). With `preventDefault`, a shortcut's key
 * repeats are blocked as well, also without a `press` handler.
 */
export type Phase = 'down' | 'press' | 'up';

/** One phase or a list of them, e.g. `'down'` or `['down', 'up']`. */
export type Phases = Phase | readonly Phase[];

export type ShortcutDetail = {
  phase: Phase;
  /** The keys actually held, in canonical form, e.g. `'arrowup+shift'`. */
  shortcut: string;
  /** The registered shortcut in canonical form, e.g. `'arrow*+shift'`. Same as `shortcut` without wildcards. */
  pattern: string;
  /** The context the shortcut was registered in. */
  context: string;
  /** The description given to `listen()`, if any. */
  description?: string;
};

/**
 * `event` is the `KeyboardEvent`, or for an `up` caused by releasing every key, the event that did it:
 * `blur`, `pagehide` or `visibilitychange`.
 */
export type ShortcutHandler = (event: KeyboardEvent | Event, detail: ShortcutDetail) => void;

/** Gets every phase of every key combination, matched or not. */
export type PhaseListener = (
  event: KeyboardEvent | Event,
  detail: { phase: Phase; /** Keys held, canonical, e.g. `'k+meta'`. */ shortcut: string },
) => void;

/** Gets the keys held right now (sorted canonical names) each time they change. */
export type KeysListener = (pressed: string[], event: KeyboardEvent | Event) => void;

export type ShortcutterOptions = {
  /**
   * Where keyboard events are listened to. Defaults to `window` in browsers.
   * Without a target (e.g. during SSR) no listeners are attached and no shortcut fires.
   */
  target?: EventTarget;
  /** Aborting this signal has the same effect as calling `destroy()`. */
  signal?: AbortSignal;
  /** Context that is active from the start and used when `listen()` gets none. Defaults to `'default'`. */
  defaultContext?: string;
  /**
   * Skip handlers while typing in `<input>`, `<textarea>`, `<select>` or a contenteditable element.
   * Defaults to `true`. Can be overridden per shortcut. Keys that compose IME text (Japanese, Chinese,
   * Korean…) are always skipped, so the Enter that confirms a word never submits.
   */
  ignoreInputs?: boolean;
  /** Call `event.preventDefault()` when a handler runs. Defaults to `false`. Can be overridden per shortcut. */
  preventDefault?: boolean;
  /** Treat the platform as macOS (`ControlOrMeta` = Meta). Detected from `navigator` by default. */
  mac?: boolean;
  /**
   * How a pressed key is matched to the keys of a shortcut:
   * - `'code'` (default): the **physical** key (`KeyboardEvent.code`). `W` `A` `S` `D` stay in the same
   *   place on every layout, which suits games and position-based controls.
   * - `'key'`: the **printed** letter (`KeyboardEvent.key`). `Control+Z` follows the key labelled Z on
   *   QWERTZ and AZERTY too, like the browser's own shortcuts. Keys that print no Latin letter (digits,
   *   punctuation, a Cyrillic or Greek layout) keep their physical name, so `Control+C` still works
   *   on a Russian layout.
   */
  match?: 'code' | 'key';
};

export type ListenOptions = {
  /** What the shortcut does, for help screens built from `shortcuts()`. */
  description?: string;
  /** Context to register in. Defaults to the shortcutter's `defaultContext`. */
  context?: string;
  /** Phases to run the handler in. Defaults to `'down'`. */
  phases?: Phases;
  /**
   * `true` (default): the held keys must be exactly these, so `Space` does not fire while `W` is
   * held (that is `W+Space`). Right for app shortcuts: releasing Shift from redo must not undo.
   *
   * `false`: fires whenever these keys are held, whatever else is held too, for game actions such
   * as kicking or jumping while running. `down` runs when the last of its keys goes down, `press`
   * on that key's repeats, `up` when one of its keys is released (also when every key is let go
   * because the page lost focus: check `event.type`). Wildcards are not supported here yet.
   */
  exact?: boolean;
  ignoreInputs?: boolean;
  preventDefault?: boolean;
};

export type UnlistenOptions = Pick<ListenOptions, 'context' | 'phases' | 'exact'>;

/** A registered shortcut, as listed by `shortcuts()`. */
export type ShortcutInfo = {
  /** The shortcut as passed to `listen()`, e.g. `'ControlOrMeta+K'`. */
  shortcut: string;
  /**
   * Canonical key names for this platform, modifiers first: `['meta', 'k']` on macOS,
   * `['control', 'k']` elsewhere. Wildcards stay as written, e.g. `'arrow*'`.
   */
  keys: string[];
  context: string;
  phases: Phase[];
  description?: string;
  /** Whether the shortcut's context is active, so the shortcut works right now. */
  active: boolean;
};

export type ShortcutsFilter = {
  /** Only shortcuts whose context is active (`true`) or inactive (`false`). */
  active?: boolean;
  /** Only shortcuts in this context. */
  context?: string;
};

export type Shortcutter = {
  /**
   * Runs `handler` when `shortcut` (e.g. `'ControlOrMeta+K'`, `'Shift+ArrowUp'`, `'Escape'`)
   * is used while `context` is active. Returns a function that removes the shortcut.
   * Throws if the same shortcut is already registered for one of the phases in that context.
   *
   * A key may contain `*`: `'Shift+Arrow*'`, `'Digit*'` (any digit), `'Key*'` (any letter),
   * `'F*'` (function keys), `'Control+*'` (any key). Each wildcard matches one key and never a
   * modifier. Within a context, an exact shortcut wins over wildcards for the same keys.
   *
   * A literal shortcut is checked by TypeScript: `'Ctlr+K'` or `'Control+/'` (use `Slash`) is a
   * type error naming the unknown key. A shortcut in a `string` variable is not checked when
   * compiling; at runtime, a key with characters other than letters and digits (`?`, `/`) or
   * another library's name (`mod`, `plus`, `super`, `win`) throws.
   */
  listen<S extends string>(
    shortcut: ShortcutString<S>,
    handler: ShortcutHandler,
    options?: ListenOptions,
  ): () => void;
  /** Removes a shortcut. Does nothing if it is not registered. */
  unlisten<S extends string>(shortcut: ShortcutString<S>, options?: UnlistenOptions): void;
  contexts: {
    /** Makes exactly these contexts active; handlers run in this order. Unknown names are allowed. */
    activate(...names: string[]): void;
    /** Names of the active contexts. */
    active(): string[];
    isActive(name: string): boolean;
  };
  /** Registered shortcuts in registration order, e.g. to build a keyboard help screen. */
  shortcuts(filter?: ShortcutsFilter): ShortcutInfo[];
  /**
   * Canonical key names of `shortcut` for this instance's platform, modifiers first:
   * `resolve('ControlOrMeta+K')` is `['meta', 'k']` on macOS. Throws on an invalid shortcut.
   */
  resolve<S extends string>(shortcut: ShortcutString<S>): string[];
  /**
   * Whether every key of `shortcut` is held right now, other keys may be held too:
   * `isPressed('Shift')`, `isPressed('Shift+W')`, `isPressed('Arrow*')` (any arrow).
   */
  isPressed<S extends string>(shortcut: ShortcutString<S>): boolean;
  /** Canonical names of the keys pressed right now, sorted. */
  pressed(): string[];
  /**
   * Calls `listener` whenever the held keys change, with the new list. Returns an unsubscribe
   * function. Fits `useSyncExternalStore` in React, or any key visualizer.
   */
  subscribe(listener: KeysListener): () => void;
  /**
   * Calls `listener` for every `down`, `press` and `up` of any key combination, whether or not a
   * shortcut matches it, before matching handlers run. Ignores contexts and the input guard.
   * Returns an unsubscribe function. Useful for key loggers, visualizers and analytics.
   */
  observe(listener: PhaseListener): () => void;
  /**
   * Calls `listener` after a shortcut is added or removed and after the active contexts change, so
   * a help screen built from `shortcuts()` can refresh. Returns an unsubscribe function.
   */
  watch(listener: () => void): () => void;
  /** Removes all event listeners. Registered shortcuts stop firing. Safe to call twice. */
  destroy(): void;
};
