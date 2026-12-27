import {
  MODIFIERS,
  combination,
  detectMac,
  isModifier,
  isModifierHeld,
  isComposing,
  isTyping,
  isWildcard,
  keyFromCode,
  parseShortcutKeys,
  wildcardMatcher,
} from './keys';
import type {
  KeysListener,
  ListenOptions,
  Phase,
  PhaseListener,
  Phases,
  ShortcutHandler,
  ShortcutInfo,
  ShortcutsFilter,
  Shortcutter,
  ShortcutterOptions,
  UnlistenOptions,
} from './types';

/** One listen() call: what shortcuts() reports. */
type Registration = {
  shortcut: string;
  keys: string[];
  pattern: string;
  context: string;
  phases: Phase[];
  description?: string;
};

type Binding = {
  handler: ShortcutHandler;
  ignoreInputs: boolean;
  preventDefault: boolean;
  registration: Registration;
  /** Set for shortcuts with wildcard keys. */
  matches?: (pressed: readonly string[]) => boolean;
};

const PHASE_NAMES: readonly Phase[] = ['down', 'press', 'up'];

/** Adds `listener` to `set` and returns the function that removes it. */
function addListener<T>(set: Set<T>, listener: T): () => void {
  if (typeof listener !== 'function') {
    throw new Error('Listener has to be a function.');
  }

  set.add(listener);
  return () => void set.delete(listener);
}

function toPhases(phases: Phases): Phase[] {
  const list: readonly unknown[] = Array.isArray(phases) ? phases : [phases];

  if (list.length === 0) {
    throw new Error('At least one phase is required.');
  }

  for (const phase of list) {
    if (!PHASE_NAMES.includes(phase as Phase)) {
      throw new Error(`Unknown phase "${String(phase)}": use down, press or up.`);
    }
  }

  return [...new Set(list as Phase[])];
}

/**
 * Creates a shortcut manager listening on `options.target` (or `window`).
 *
 * @example
 * const shortcutter = createShortcutter();
 * shortcutter.listen('ControlOrMeta+K', () => openPalette(), { preventDefault: true });
 */
export function createShortcutter(options: ShortcutterOptions = {}): Shortcutter {
  const target: EventTarget | undefined =
    options.target ?? (typeof window === 'undefined' ? undefined : window);
  const defaultContext = options.defaultContext ?? 'default';
  const ignoreInputs = options.ignoreInputs ?? true;
  const preventDefault = options.preventDefault ?? false;
  const mac = options.mac ?? detectMac();
  const byKey = options.match === 'key';

  /** context → `${pattern}|${phase}` → binding (exact and wildcard shortcuts alike) */
  const registry = new Map<string, Map<string, Binding>>();
  /** context → wildcard bindings, checked when no exact shortcut matches */
  const wildcards = new Map<string, Set<Binding>>();
  /** context → `exact: false` bindings, which fire whatever else is held */
  const loose = new Map<string, Set<Binding>>();
  /** `exact: false` bindings whose keys are all held: they had `down` and wait for their `up`. */
  const looseHeld = new Set<Binding>();
  const registrations = new Set<Registration>();
  const pressed = new Set<string>();
  /**
   * The combination that got `down` and has not had its `up` yet, or `''`. Only it gets `press` and
   * `up`, once.
   */
  let current = '';
  /** Whether `current`'s `down` ran a handler with `preventDefault`: its key repeats are blocked too. */
  let blocked = false;
  /**
   * Combinations another key interrupted while they were held (Space, then Shift joined). Releasing
   * that key brings the combination back with a new `down`; keys left after any other release
   * (Control lifted before K) do not start anything.
   */
  let interrupted: string[] = [];
  /** `event.code` → the name it was pressed as, so its keyup releases the same name. */
  const names = new Map<string, string>();
  /** `match: 'key'`: the letter each physical key printed last time, for presses that print none. */
  const learned = new Map<string, string>();
  const subscribers = new Set<KeysListener>();
  const observers = new Set<PhaseListener>();
  const watchers = new Set<() => void>();
  let active: string[] = [defaultContext];

  /** Tells watchers that shortcuts() or the active contexts changed. */
  function changed(): void {
    for (const watcher of watchers) watcher();
  }

  /** Tells subscribers about a change of the held keys (`before` is the combination before it). */
  function notify(before: string, event: KeyboardEvent | Event): void {
    if (combination(pressed) === before) return;

    const keys = [...pressed].sort();

    for (const listener of subscribers) listener(keys, event);
  }

  /** Ends the current combination with `up`, once. */
  function release(event: KeyboardEvent | Event): void {
    const keys = current;

    current = '';
    blocked = false;
    dispatch(keys, 'up', event);
  }

  /** Starts a combination with `down`. */
  function start(keys: string, event: KeyboardEvent | Event): void {
    current = keys;
    dispatch(keys, 'down', event);
  }

  /** After a release: the keys still held come back if another key had interrupted them. */
  function resume(event: KeyboardEvent | Event): void {
    const keys = combination(pressed);
    const index = interrupted.lastIndexOf(keys);

    if (!pressed.size) interrupted = [];
    else if (index >= 0) {
      interrupted.length = index;
      if ([...pressed].some((key) => !isModifier(key))) start(keys, event);
    }
  }

  /** Ends the current combination if the held keys changed under it (e.g. a lost keyup). */
  function releaseIfChanged(event: KeyboardEvent | Event): void {
    if (current !== combination(pressed)) release(event);
  }

  /** Runs a handler unless the input guard stops it. Returns whether it called preventDefault. */
  function runBinding(
    binding: Binding,
    context: string,
    phase: Phase,
    keys: string,
    event: KeyboardEvent | Event,
  ): boolean {
    if (
      event.type.startsWith('key') &&
      isTyping(event as KeyboardEvent) &&
      (binding.ignoreInputs || isComposing(event as KeyboardEvent))
    ) {
      return false;
    }
    if (binding.preventDefault) event.preventDefault();

    const { pattern, description } = binding.registration;

    binding.handler(event, { phase, shortcut: keys, pattern, context, description });
    return binding.preventDefault;
  }

  /**
   * `exact: false` bindings after the held keys changed: `down` once all their keys are held (`key`
   * just went down and is one of them), `press` on repeats of their keys, `up` once one is gone.
   * Handlers run only while their context is active.
   */
  function syncLoose(event: KeyboardEvent | Event, key = '', repeat = false): void {
    for (const [context, set] of loose) {
      for (const binding of set) {
        const { keys, phases } = binding.registration;
        const all = keys.every((name) => pressed.has(name));
        const on = active.includes(context);
        let phase: Phase | undefined;

        if (looseHeld.has(binding)) {
          if (!all) {
            looseHeld.delete(binding);
            phase = 'up';
          } else if (repeat && keys.includes(key)) phase = 'press';
        } else if (all && on && !repeat && keys.includes(key)) {
          looseHeld.add(binding);
          phase = 'down';
        }

        if (phase && on && phases.includes(phase)) {
          runBinding(binding, context, phase, combination(pressed), event);
        } else if (phase === 'press' && binding.preventDefault) {
          event.preventDefault();
        }
      }
    }
  }

  function dispatch(keys: string, phase: Phase, event: KeyboardEvent | Event): void {
    if (keys === '') return;

    for (const observer of observers) observer(event, { phase, shortcut: keys });

    const held = keys.split('+');

    const run = (binding: Binding, context: string) => {
      // A held key the page took over stays taken: its repeats are blocked, press handler or not.
      if (runBinding(binding, context, phase, keys, event) && phase === 'down') blocked = true;
    };

    // activate() replaces `active`, so a handler switching contexts does not affect this loop.
    for (const context of active) {
      const exact = registry.get(context)?.get(`${keys}|${phase}`);

      if (exact) {
        run(exact, context);
        continue;
      }

      for (const binding of wildcards.get(context) ?? []) {
        if (binding.registration.phases.includes(phase) && binding.matches!(held)) {
          run(binding, context);
        }
      }
    }
  }

  /**
   * AltGr types characters (`@`, `ą`, `€`). Windows reports it as Control+Alt, so without this a
   * `Control+Alt+…` shortcut would fire while typing. macOS has no AltGr: Option is Alt there.
   */
  function isAltGraph(event: KeyboardEvent): boolean {
    return !mac && event.ctrlKey && event.altKey && event.getModifierState?.('AltGraph') === true;
  }

  /**
   * The canonical name of the key behind `event`: its physical position (`match: 'code'`), or the
   * Latin letter it prints (`match: 'key'`), see {@link ShortcutterOptions.match}.
   */
  function nameOf(event: KeyboardEvent): string {
    const physical = keyFromCode(event.code);

    if (!byKey || isModifier(physical)) return physical;

    const printed = event.key?.length === 1 ? event.key.toLowerCase() : '';

    if (/^[a-z]$/.test(printed)) {
      learned.set(event.code, printed);
      return printed;
    }

    const known = learned.get(event.code);

    if (known) return known;

    // Punctuation on a letter key (`,` where QWERTY has M, on AZERTY) must not take that letter's
    // name, because the letter is printed by another key. Other scripts keep the physical name.
    if (/^[a-z]$/.test(physical) && printed && !event.altKey && /[^\p{L}\p{M}]/u.test(printed)) {
      return printed;
    }

    return physical;
  }

  /**
   * Trusts the event's modifier flags over our own record: drops modifiers released where we could
   * not see it (keyup lost), and adds modifiers pressed before the page had focus (keydown lost).
   * Under AltGr, Control and Alt are not counted.
   */
  function syncModifiers(event: KeyboardEvent, key: string): void {
    const altGraph = isAltGraph(event);

    for (const modifier of MODIFIERS) {
      if (altGraph && (modifier === 'control' || modifier === 'alt')) pressed.delete(modifier);
      else if (modifier === key) continue;
      else if (isModifierHeld(event, modifier)) pressed.add(modifier);
      else pressed.delete(modifier);
    }
  }

  /** Forgets the names of keys that are no longer pressed. */
  function forget(): void {
    for (const [code, name] of names) {
      if (!pressed.has(name)) names.delete(code);
    }
  }

  function onKeyDown(event: KeyboardEvent): void {
    const key = names.get(event.code) ?? nameOf(event);

    if (!key) return;

    const before = combination(pressed);

    syncModifiers(event, key);
    syncLoose(event);

    if (isAltGraph(event) && (key === 'control' || key === 'alt')) {
      notify(before, event);
      releaseIfChanged(event);
      return;
    }

    if (pressed.has(key)) {
      notify(before, event);
      syncLoose(event, key, true);
      releaseIfChanged(event);
      if (!current) {
        resume(event);
        return;
      }
      // Key repeat: only for the combination that went down.
      dispatch(current, 'press', event);
      if (blocked) event.preventDefault();
      return;
    }

    pressed.add(key);
    names.set(event.code, key);
    notify(before, event);
    // Another key joined: the combination before it ends, the new one goes down.
    if (current) interrupted.push(current);
    release(event);
    start(combination(pressed), event);
    syncLoose(event, key);
  }

  function onKeyUp(event: KeyboardEvent): void {
    const key = names.get(event.code) ?? nameOf(event);
    const before = combination(pressed);

    syncModifiers(event, key);

    if (!pressed.has(key)) {
      notify(before, event);
      syncLoose(event);
      releaseIfChanged(event);
      return;
    }

    pressed.delete(key);

    // macOS sends no keyup for other keys while Meta is held, so they would stay "pressed".
    if (key === 'meta') {
      for (const other of pressed) {
        if (!isModifier(other)) pressed.delete(other);
      }
    }

    forget();
    notify(before, event);
    release(event);
    syncLoose(event);
    resume(event);
  }

  /**
   * Releases every key when their keyups can no longer reach us: the window lost focus, the page is
   * being left (pagehide, also when it goes into the back/forward cache) or the tab was hidden.
   */
  function onRelease(event: Event): void {
    if (event.type === 'visibilitychange' && document.visibilityState !== 'hidden') return;

    const previous = combination(pressed);

    pressed.clear();
    names.clear();
    interrupted = [];
    notify(previous, event);
    release(event);
    syncLoose(event);
  }

  const listeners = new AbortController();
  const on = (on: EventTarget | undefined, type: string, listener: EventListener) =>
    on?.addEventListener(type, listener, { signal: listeners.signal });

  on(target, 'keydown', onKeyDown as EventListener);
  on(target, 'keyup', onKeyUp as EventListener);
  on(target, 'blur', onRelease);

  if (target && typeof window !== 'undefined') {
    on(window, 'pagehide', onRelease);
    on(document, 'visibilitychange', onRelease);
  }

  function destroy(): void {
    listeners.abort();
    pressed.clear();
    names.clear();
    looseHeld.clear();
    current = '';
    subscribers.clear();
    observers.clear();
    watchers.clear();
  }

  if (options.signal?.aborted) {
    destroy();
  } else {
    on(options.signal, 'abort', destroy);
  }

  function isPressed(shortcut: string): boolean {
    const keys = parseShortcutKeys(shortcut, mac);

    return keys.every((key) =>
      isWildcard(key)
        ? [...pressed].some((held) => wildcardMatcher([key])([held]))
        : pressed.has(key),
    );
  }

  /** Removes one phase of a binding, and the binding's registration once no phase is left. */
  function remove(context: string, key: string, phase: Phase, only?: Binding): void {
    const bindings = registry.get(context);
    const binding = bindings?.get(key);

    if (!binding || (only && binding !== only)) return;

    bindings!.delete(key);

    const registration = binding.registration;

    registration.phases = registration.phases.filter((other) => other !== phase);
    if (registration.phases.length === 0) {
      registrations.delete(registration);
      wildcards.get(context)?.delete(binding);
      loose.get(context)?.delete(binding);
      looseHeld.delete(binding);
    }
    changed();
  }

  function listen(shortcut: string, handler: ShortcutHandler, opts: ListenOptions = {}) {
    if (typeof handler !== 'function') {
      throw new Error(`Handler for shortcut "${shortcut}" has to be a function.`);
    }

    const keys = parseShortcutKeys(shortcut, mac);
    const exact = opts.exact ?? true;
    // `exact: false` bindings live under their own keys: they never match a whole combination.
    const pattern = combination(keys);
    const slot = (exact ? '' : '~') + pattern;
    const phases = toPhases(opts.phases ?? 'down');
    const context = opts.context ?? defaultContext;
    const bindings = registry.get(context) ?? new Map<string, Binding>();

    if (!exact && keys.some(isWildcard)) {
      throw new Error(`Shortcut "${shortcut}": exact: false does not take wildcards.`);
    }

    for (const phase of phases) {
      if (bindings.has(`${slot}|${phase}`)) {
        throw new Error(
          `Shortcut "${shortcut}" is already registered for "${phase}" in the "${context}" context.`,
        );
      }
    }

    const registration: Registration = {
      shortcut,
      keys,
      pattern,
      context,
      phases: [...phases],
      description: opts.description,
    };
    const binding: Binding = {
      handler,
      ignoreInputs: opts.ignoreInputs ?? ignoreInputs,
      preventDefault: opts.preventDefault ?? preventDefault,
      registration,
      matches: keys.some(isWildcard) ? wildcardMatcher(keys) : undefined,
    };

    registry.set(context, bindings);
    phases.forEach((phase) => bindings.set(`${slot}|${phase}`, binding));
    registrations.add(registration);

    if (binding.matches) {
      const set = wildcards.get(context) ?? new Set<Binding>();

      wildcards.set(context, set.add(binding));
    }
    if (!exact) loose.set(context, (loose.get(context) ?? new Set<Binding>()).add(binding));
    changed();

    return () => {
      // `only`: leave it alone if someone registered the shortcut again in the meantime.
      for (const phase of phases) remove(context, `${slot}|${phase}`, phase, binding);
    };
  }

  function unlisten(shortcut: string, opts: UnlistenOptions = {}): void {
    const pattern =
      (opts.exact === false ? '~' : '') + combination(parseShortcutKeys(shortcut, mac));
    const context = opts.context ?? defaultContext;

    for (const phase of toPhases(opts.phases ?? 'down'))
      remove(context, `${pattern}|${phase}`, phase);
  }

  function shortcuts(filter: ShortcutsFilter = {}): ShortcutInfo[] {
    const list: ShortcutInfo[] = [];

    for (const { shortcut, keys, context, phases, description } of registrations) {
      const isActive = active.includes(context);

      if ((filter.active ?? isActive) !== isActive || (filter.context ?? context) !== context)
        continue;

      list.push({
        shortcut,
        keys: [...keys],
        context,
        phases: [...phases],
        ...(description === undefined ? {} : { description }),
        active: isActive,
      });
    }

    return list;
  }

  return {
    listen,
    unlisten,
    contexts: {
      activate(...names: string[]) {
        for (const name of names) {
          if (typeof name !== 'string' || name === '') {
            throw new Error('Context name has to be a non-empty string.');
          }
        }

        active = [...new Set(names)];
        changed();
      },
      active: () => [...active],
      isActive: (name: string) => active.includes(name),
    },
    shortcuts,
    resolve: (shortcut: string) => parseShortcutKeys(shortcut, mac),
    isPressed,
    pressed: () => [...pressed].sort(),
    subscribe: (listener: KeysListener) => addListener(subscribers, listener),
    observe: (listener: PhaseListener) => addListener(observers, listener),
    watch: (listener: () => void) => addListener(watchers, listener),
    destroy,
  };
}
