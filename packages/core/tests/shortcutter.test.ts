import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { createShortcutter, type ShortcutterOptions } from '../src/index';
import { keyboard } from './keyboard';

function setup(options: ShortcutterOptions = {}) {
  const target = options.target ?? new EventTarget();
  const sc = createShortcutter({ mac: false, ...options, target });
  const kb = keyboard(target);
  const handler = vi.fn();
  const phases = () => handler.mock.calls.map(([, detail]) => detail.phase as string);

  return { sc, kb, handler, phases, target };
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('createShortcutter', () => {
  describe('phases', () => {
    it('fires "down" once when the whole combination is pressed (default phase)', () => {
      const { sc, kb, handler, phases } = setup();

      sc.listen('Control+K', handler);
      kb.down('ControlLeft');
      expect(phases()).toEqual([]);

      kb.down('KeyK');
      kb.down('KeyK', { repeat: true });
      kb.up('KeyK');

      expect(phases()).toEqual(['down']);
    });

    it('fires "press" on key repeat and "up" on release', () => {
      const { sc, kb, handler, phases } = setup();

      sc.listen('A', handler, { phases: ['down', 'press', 'up'] });
      kb.down('KeyA');
      kb.down('KeyA', { repeat: true });
      kb.down('KeyA', { repeat: true });
      kb.up('KeyA');

      expect(phases()).toEqual(['down', 'press', 'press', 'up']);
    });

    it('fires "up" when another key joins the combination', () => {
      const { sc, kb, handler, phases } = setup();

      sc.listen('A', handler, { phases: ['down', 'up'] });
      kb.down('KeyA');
      kb.down('KeyS');

      expect(phases()).toEqual(['down', 'up']);
    });

    it('fires "down" again for a combination another key interrupted, once that key is let go', () => {
      const { sc, kb, handler, phases } = setup();

      sc.listen('A', handler, { phases: ['down', 'up'] });
      kb.down('KeyA');
      kb.down('KeyS'); // S joins: A ends
      kb.up('KeyS'); // A is still held: it comes back

      expect(phases()).toEqual(['down', 'up', 'down']);
    });

    it('gives a combination that came back its own "press" and one "up"', () => {
      const { sc, kb, handler, phases } = setup();

      sc.listen('A', handler, { phases: ['down', 'press', 'up'] });
      kb.down('KeyA');
      kb.down('KeyS');
      kb.up('KeyS');
      kb.down('KeyA', { repeat: true });
      kb.up('KeyA');

      expect(phases()).toEqual(['down', 'up', 'down', 'press', 'up']);
    });

    it('does not start keys left after a release that nothing interrupted (0.2 did)', () => {
      const { sc, kb, handler } = setup();
      const k = vi.fn();

      sc.listen('Control+K', handler);
      sc.listen('K', k);
      kb.down('ControlLeft');
      kb.down('KeyK');
      kb.up('ControlLeft'); // Control lifted before K, as people often do
      const repeat = kb.down('KeyK', { repeat: true });
      kb.up('KeyK');

      expect(handler).toHaveBeenCalledOnce();
      expect(k).not.toHaveBeenCalled();
      expect(repeat.defaultPrevented).toBe(false);
    });

    it('does not bring back a combination of modifiers only', () => {
      const { sc, kb, handler, phases } = setup();

      sc.listen('Meta', handler, { phases: ['down', 'up'] });
      kb.down('MetaLeft');
      kb.down('KeyK'); // ⌘K: Meta alone ends
      kb.up('KeyK'); // still holding ⌘: no second "down" for a hold-⌘ listener to flash
      kb.up('MetaLeft');

      expect(phases()).toEqual(['down', 'up']);
    });

    it('brings Space back each time Shift is pressed and let go while Space is held', () => {
      const { sc, kb } = setup();
      const seen: string[] = [];
      const pan =
        (name: string) =>
        (_event: Event, { phase }: { phase: string }) =>
          seen.push(`${name} ${phase}`);

      sc.listen('Space', pan('down'), { phases: ['down', 'up'], preventDefault: true });
      sc.listen('Shift+Space', pan('up'), { phases: ['down', 'up'], preventDefault: true });
      kb.down('Space');
      for (let i = 0; i < 3; i++) {
        kb.down('ShiftLeft');
        expect(kb.down('Space', { repeat: true }).defaultPrevented).toBe(true);
        kb.up('ShiftLeft');
        expect(kb.down('Space', { repeat: true }).defaultPrevented).toBe(true);
      }
      kb.up('Space');

      expect(seen).toEqual([
        'down down',
        ...Array.from({ length: 3 }, () => ['down up', 'up down', 'up up', 'down down']).flat(),
        'down up',
      ]);
    });

    it('forgets interrupted combinations when every key is released', () => {
      const { sc, kb, handler, phases } = setup();

      sc.listen('A', handler, { phases: ['down', 'up'] });
      kb.down('KeyA');
      kb.down('KeyS');
      kb.blur(); // everything released
      kb.down('KeyS');
      kb.down('KeyA'); // a new combination: S+A, not A
      kb.up('KeyS'); // A was never interrupted on its own this time

      expect(phases()).toEqual(['down', 'up']);
    });

    it('fires "up" for the combination that went down when a lost keyup drops a modifier', () => {
      const { sc, kb, handler, phases } = setup();
      const k = vi.fn();

      sc.listen('Control+K', handler, { phases: ['down', 'up'] });
      sc.listen('K', k, { phases: ['down', 'up'] });
      kb.down('ControlLeft');
      kb.down('KeyK');
      kb.lose('ControlLeft'); // released without a keyup reaching us
      kb.up('KeyK');

      expect(phases()).toEqual(['down', 'up']);
      expect(k).not.toHaveBeenCalled();
    });

    it('reports every combination to observe() as down, then up, never one without the other', () => {
      const { sc, kb } = setup();
      const seen: string[] = [];

      sc.observe((_event, { phase, shortcut }) => seen.push(`${phase} ${shortcut}`));
      kb.down('KeyF');
      kb.down('KeyJ');
      kb.up('KeyJ');
      kb.up('KeyF');

      // F is still held after J is let go: it comes back, and ends with its own up.
      expect(seen).toEqual(['down f', 'up f', 'down f+j', 'up f+j', 'down f', 'up f']);
    });

    it('rejects unknown and empty phases', () => {
      const { sc, handler } = setup();

      // @ts-expect-error -- runtime guard for JS users and 0.2 strings
      expect(() => sc.listen('A', handler, { phases: 'down|up' })).toThrow(
        'Unknown phase "down|up"',
      );
      expect(() => sc.listen('A', handler, { phases: [] })).toThrow('At least one phase');
    });
  });

  describe('keys', () => {
    it('rejects characters and other libraries’ names that would never fire', () => {
      const { sc, handler } = setup();
      // Plain strings, as JavaScript callers pass them: the types would reject these at compile time.
      const listen = (shortcut: string, run: () => void) => sc.listen(shortcut as 'A', run);

      expect(() => listen('?', handler)).toThrow('Unknown key "?" in "?"');
      expect(() => listen('Shift+/', handler)).toThrow('Unknown key "/"');
      expect(() => listen('Mod+K', handler)).toThrow('Unknown key "Mod" in "Mod+K"');
      expect(() => listen('$mod+K', handler)).toThrow('Unknown key "$mod"');
      expect(() => listen('ctrl+plus', handler)).toThrow('Unknown key "plus"');
      expect(() => sc.isPressed('Win' as never)).toThrow('Unknown key "Win"');

      // Names, aliases and wildcards still work.
      for (const shortcut of [
        'Shift+Slash',
        'ctrl+k',
        'Cmd+Comma',
        'Digit*',
        'Shift+Arrow*',
        '*',
      ]) {
        expect(() => listen(shortcut, handler)()).not.toThrow();
      }
    });

    it('matches left and right modifiers alike', () => {
      const { sc, kb, handler } = setup();

      sc.listen('Shift+A', handler);
      kb.down('ShiftRight');
      kb.down('KeyA');

      expect(handler).toHaveBeenCalledTimes(1);
    });

    it('maps ControlOrMeta to Control outside macOS', () => {
      const { sc, kb, handler } = setup({ mac: false });

      sc.listen('ControlOrMeta+K', handler);
      kb.down('MetaLeft');
      kb.down('KeyK');
      expect(handler).not.toHaveBeenCalled();

      kb.up('KeyK');
      kb.up('MetaLeft');
      kb.down('ControlLeft');
      kb.down('KeyK');
      expect(handler).toHaveBeenCalledTimes(1);
    });

    it('maps ControlOrMeta to Meta on macOS', () => {
      const { sc, kb, handler } = setup({ mac: true });

      sc.listen('ControlOrMeta+K', handler);
      kb.down('MetaLeft');
      kb.down('KeyK');

      expect(handler).toHaveBeenCalledTimes(1);
    });

    it('passes the event and details to the handler', () => {
      const { sc, kb, handler } = setup();

      sc.listen('Shift+Digit1', handler, { context: 'default' });
      kb.down('ShiftLeft');
      const event = kb.down('Digit1');

      expect(handler).toHaveBeenCalledWith(event, {
        phase: 'down',
        shortcut: '1+shift',
        pattern: '1+shift',
        context: 'default',
        description: undefined,
      });
    });

    it('reports pressed keys', () => {
      const { sc, kb } = setup();

      kb.down('ShiftLeft');
      kb.down('KeyA');

      expect(sc.pressed()).toEqual(['a', 'shift']);
    });

    it('recovers when macOS swallows keyups while Meta is held', () => {
      const { sc, kb, handler } = setup({ mac: true });

      sc.listen('K', handler);
      kb.down('MetaLeft');
      kb.down('KeyK');
      kb.up('MetaLeft'); // no keyup for K arrives on macOS
      kb.down('KeyK');

      expect(handler).toHaveBeenCalledTimes(1);
      expect(sc.pressed()).toEqual(['k']);
    });

    it('counts a modifier whose keydown was lost (e.g. held before the page had focus)', () => {
      const { sc, kb, handler } = setup({ mac: true });

      sc.listen('ControlOrMeta+K', handler);
      kb.down('KeyK', { metaKey: true }); // no MetaLeft keydown before it

      expect(handler).toHaveBeenCalledTimes(1);
      expect(sc.pressed()).toEqual(['k', 'meta']);
    });

    it('drops a modifier whose keyup was lost (e.g. released in another window)', () => {
      const { sc, kb, handler } = setup();

      sc.listen('K', handler);
      kb.down('ControlLeft');
      kb.lose('ControlLeft'); // released without a keyup reaching us
      kb.down('KeyK');

      expect(handler).toHaveBeenCalledTimes(1);
    });
  });

  describe('wildcards', () => {
    it('matches any key of a group: Shift+Arrow*', () => {
      const { sc, kb, handler } = setup();

      sc.listen('Shift+Arrow*', handler);
      kb.down('ShiftLeft');
      kb.press('ArrowUp');
      kb.press('ArrowLeft');
      kb.press('KeyA');

      expect(handler.mock.calls.map(([, detail]) => detail.shortcut)).toEqual([
        'arrowup+shift',
        'arrowleft+shift',
      ]);
      expect(handler.mock.calls[0]![1].pattern).toBe('arrow*+shift');
    });

    it('matches exactly one key per wildcard and nothing extra', () => {
      const { sc, kb, handler } = setup();

      sc.listen('Shift+Arrow*', handler);
      kb.down('ShiftLeft');
      kb.down('ArrowUp'); // match
      kb.down('ArrowLeft'); // two arrows: no match
      kb.up('ArrowLeft');
      kb.up('ArrowUp');
      kb.up('ShiftLeft');
      kb.press('ArrowDown'); // without Shift: no match
      kb.down('ShiftLeft');
      kb.down('KeyA'); // not an arrow: no match

      // The second match is Shift+ArrowUp coming back once ArrowLeft is let go.
      expect(handler.mock.calls.map(([, detail]) => detail.shortcut)).toEqual([
        'arrowup+shift',
        'arrowup+shift',
      ]);
    });

    it('never lets a wildcard stand for a modifier', () => {
      const { sc, kb, handler } = setup();

      sc.listen('Control+*', handler);
      kb.down('ControlLeft');
      kb.down('ShiftLeft');
      expect(handler).not.toHaveBeenCalled();

      kb.up('ShiftLeft');
      kb.press('KeyQ');
      expect(handler).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['Digit*', 'Digit7', 'KeyA'],
      ['Key*', 'KeyQ', 'Digit1'],
      ['F*', 'F12', 'KeyF'],
      ['Numpad*', 'Numpad5', 'Digit5'],
    ])('%s matches %s but not %s', (shortcut, yes, no) => {
      const { sc, kb, handler } = setup();

      sc.listen(shortcut, handler);
      kb.press(yes);
      kb.press(no);

      expect(handler).toHaveBeenCalledTimes(1);
    });

    it('lets an exact shortcut win over a wildcard in the same context', () => {
      const { sc, kb } = setup();
      const calls: string[] = [];

      sc.listen('Shift+Arrow*', () => calls.push('wildcard'));
      sc.listen('Shift+ArrowUp', () => calls.push('exact'));
      sc.listen('Shift+Arrow*', () => calls.push('modal wildcard'), { context: 'modal' });
      sc.contexts.activate('default', 'modal');
      kb.down('ShiftLeft');
      kb.press('ArrowUp');
      kb.press('ArrowDown');

      expect(calls).toEqual(['exact', 'modal wildcard', 'wildcard', 'modal wildcard']);
    });

    it('supports phases, removal and duplicate checks like exact shortcuts', () => {
      const { sc, kb, handler, phases } = setup();
      const off = sc.listen('Digit*', handler, { phases: ['down', 'up'] });

      expect(() => sc.listen('digit*', () => {}, { phases: 'up' })).toThrow('already registered');
      kb.press('Digit1');
      off();
      kb.press('Digit2');

      expect(phases()).toEqual(['down', 'up']);
    });
  });

  describe('shortcuts()', () => {
    it('lists registrations with keys for the platform, modifiers first', () => {
      const { sc } = setup({ mac: true });

      sc.listen('k+ControlOrMeta', () => {}, { description: 'Open the palette' });
      sc.listen('Escape', () => {}, { context: 'modal', phases: ['down', 'up'] });
      sc.listen('Shift+Arrow*', () => {}, { description: 'Move the selection' });

      expect(sc.shortcuts()).toEqual([
        {
          shortcut: 'k+ControlOrMeta',
          keys: ['meta', 'k'],
          context: 'default',
          phases: ['down'],
          description: 'Open the palette',
          active: true,
        },
        {
          shortcut: 'Escape',
          keys: ['escape'],
          context: 'modal',
          phases: ['down', 'up'],
          active: false,
        },
        {
          shortcut: 'Shift+Arrow*',
          keys: ['shift', 'arrow*'],
          context: 'default',
          phases: ['down'],
          description: 'Move the selection',
          active: true,
        },
      ]);
    });

    it('filters by active state and context', () => {
      const { sc } = setup();

      sc.listen('A', () => {});
      sc.listen('B', () => {}, { context: 'modal' });

      expect(sc.shortcuts({ active: true }).map((s) => s.shortcut)).toEqual(['A']);
      expect(sc.shortcuts({ active: false }).map((s) => s.shortcut)).toEqual(['B']);
      expect(sc.shortcuts({ context: 'modal' }).map((s) => s.shortcut)).toEqual(['B']);

      sc.contexts.activate('modal');
      expect(sc.shortcuts({ active: true }).map((s) => s.shortcut)).toEqual(['B']);
    });

    it('drops shortcuts once all their phases are removed', () => {
      const { sc } = setup();
      const off = sc.listen('A', () => {});

      sc.listen('B', () => {}, { phases: ['down', 'up'] });
      off();
      sc.unlisten('B', { phases: 'down' });
      expect(sc.shortcuts()).toEqual([expect.objectContaining({ shortcut: 'B', phases: ['up'] })]);

      sc.unlisten('B', { phases: 'up' });
      expect(sc.shortcuts()).toEqual([]);
    });

    it('passes the description to the handler', () => {
      const { sc, kb, handler } = setup();

      sc.listen('A', handler, { description: 'Archive' });
      kb.press('KeyA');

      expect(handler.mock.calls[0]![1].description).toBe('Archive');
    });

    it('returns copies that cannot change the registry', () => {
      const { sc } = setup();

      sc.listen('A', () => {});
      sc.shortcuts()[0]!.phases.push('up');

      expect(sc.shortcuts()[0]!.phases).toEqual(['down']);
    });
  });

  describe('isPressed and resolve', () => {
    it('checks held keys by name, alias, combination or wildcard', () => {
      const { sc, kb } = setup({ mac: true });

      kb.down('ShiftLeft');
      kb.down('KeyW');

      expect(sc.isPressed('Shift')).toBe(true);
      expect(sc.isPressed('w')).toBe(true);
      expect(sc.isPressed('KeyW+Shift')).toBe(true);
      expect(sc.isPressed('Key*')).toBe(true);
      expect(sc.isPressed('Arrow*')).toBe(false);
      expect(sc.isPressed('ControlOrMeta')).toBe(false);
      expect(sc.isPressed('Shift+A')).toBe(false);
    });

    it('resolves shortcuts for the platform, modifiers first', () => {
      expect(setup({ mac: true }).sc.resolve('k+ControlOrMeta')).toEqual(['meta', 'k']);
      expect(setup({ mac: false }).sc.resolve('k+ControlOrMeta')).toEqual(['control', 'k']);
      // @ts-expect-error -- runtime guard for JS users
      expect(() => setup().sc.resolve('')).toThrow();
    });
  });

  describe('subscribe', () => {
    it('reports the held keys whenever they change', () => {
      const { sc, kb } = setup();
      const seen: string[][] = [];

      sc.subscribe((keys) => seen.push(keys));
      kb.down('ShiftLeft');
      kb.down('KeyA');
      kb.down('KeyA', { repeat: true }); // no change: not reported
      kb.up('KeyA');
      kb.up('ShiftLeft');

      expect(seen).toEqual([['shift'], ['a', 'shift'], ['shift'], []]);
    });

    it('reports keys released by blur and passes the event', () => {
      const { sc, kb } = setup();
      const listener = vi.fn();

      kb.down('KeyA');
      sc.subscribe(listener);
      kb.blur();

      expect(listener).toHaveBeenCalledWith([], expect.objectContaining({ type: 'blur' }));
    });

    it('stops after unsubscribing or destroy()', () => {
      const { sc, kb } = setup();
      const first = vi.fn();
      const second = vi.fn();

      sc.subscribe(first)();
      sc.subscribe(second);
      sc.destroy();
      kb.down('KeyA');

      expect(first).not.toHaveBeenCalled();
      expect(second).not.toHaveBeenCalled();
    });

    it('requires a function', () => {
      const { sc } = setup();

      // @ts-expect-error -- runtime guard
      expect(() => sc.subscribe()).toThrow('has to be a function');
    });
  });

  describe('stopping propagation in a handler', () => {
    it('lets an inner shortcutter decide whether an outer one sees the key', () => {
      const outerTarget = document.createElement('div');
      const innerTarget = outerTarget.appendChild(document.createElement('div'));
      const outer = createShortcutter({ mac: false, target: outerTarget });
      const inner = createShortcutter({ mac: false, target: innerTarget });
      const kb = keyboard(innerTarget);
      const closePanel = vi.fn();
      let autocompleteOpen = true;

      outer.listen('Escape', closePanel);
      inner.listen('Escape', (event) => {
        if (!autocompleteOpen) return;
        autocompleteOpen = false;
        event.stopPropagation();
      });

      kb.down('Escape');
      expect(closePanel).not.toHaveBeenCalled();
      expect(outer.pressed()).toEqual([]); // the stopped keydown never reached it

      kb.up('Escape'); // its keyup is ignored
      expect(outer.pressed()).toEqual([]);

      kb.press('Escape'); // autocomplete closed: not stopped any more
      expect(closePanel).toHaveBeenCalledOnce();
    });
  });

  describe('watch', () => {
    it('is called when shortcuts are added or removed and when contexts change', () => {
      const { sc } = setup();
      const watcher = vi.fn();
      const stop = sc.watch(watcher);

      const off = sc.listen('K', vi.fn());
      expect(watcher).toHaveBeenCalledTimes(1);

      sc.contexts.activate('default', 'editor');
      expect(watcher).toHaveBeenCalledTimes(2);

      off();
      expect(watcher).toHaveBeenCalledTimes(3);

      sc.listen('J', vi.fn());
      sc.unlisten('J');
      expect(watcher).toHaveBeenCalledTimes(5);

      stop();
      sc.listen('L', vi.fn());
      expect(watcher).toHaveBeenCalledTimes(5);
    });

    it('stops after destroy() and rejects non-functions', () => {
      const { sc } = setup();
      const watcher = vi.fn();

      sc.watch(watcher);
      sc.destroy();
      sc.listen('K', vi.fn());

      expect(watcher).not.toHaveBeenCalled();
      expect(() => sc.watch('nope' as never)).toThrow('Listener has to be a function.');
    });
  });

  describe('observe', () => {
    it('reports every phase of every combination, registered or not', () => {
      const { sc, kb } = setup();
      const seen: string[] = [];

      sc.observe((_event, { phase, shortcut }) => seen.push(`${shortcut} ${phase}`));
      kb.down('ShiftLeft');
      kb.down('KeyA');
      kb.down('KeyA', { repeat: true });
      kb.up('KeyA');
      kb.up('ShiftLeft');

      expect(seen).toEqual([
        'shift down',
        'shift up',
        'a+shift down',
        'a+shift press',
        'a+shift up',
        // Shift alone did not go down again after A was released, so it gets no second up.
      ]);
    });

    it('runs before matching handlers and ignores contexts and the input guard', () => {
      const { sc, kb } = setup();
      const order: string[] = [];

      sc.observe(() => order.push('observer'));
      sc.listen('A', () => order.push('handler'));
      sc.contexts.activate('elsewhere');
      kb.down('KeyA');
      kb.up('KeyA');
      sc.contexts.activate('default');
      kb.down('KeyA');

      expect(order).toEqual(['observer', 'observer', 'observer', 'handler']);
    });

    it('stops after unsubscribing or destroy()', () => {
      const { sc, kb } = setup();
      const first = vi.fn();
      const second = vi.fn();

      sc.observe(first)();
      sc.observe(second);
      sc.destroy();
      kb.down('KeyA');

      expect(first).not.toHaveBeenCalled();
      expect(second).not.toHaveBeenCalled();
    });
  });

  describe('leaving the page', () => {
    it('releases all keys and fires "up" on pagehide (e.g. a shortcut navigated away)', () => {
      const { sc, kb, handler, phases } = setup();

      sc.listen('D', handler, { phases: ['down', 'up'] });
      kb.down('KeyD');
      window.dispatchEvent(new Event('pagehide'));

      expect(phases()).toEqual(['down', 'up']);
      expect(sc.pressed()).toEqual([]);
    });

    it('releases all keys when the tab is hidden', () => {
      const { sc, kb } = setup();
      const visibility = vi.spyOn(document, 'visibilityState', 'get');

      kb.down('KeyA');
      visibility.mockReturnValue('visible');
      document.dispatchEvent(new Event('visibilitychange'));
      expect(sc.pressed()).toEqual(['a']);

      visibility.mockReturnValue('hidden');
      document.dispatchEvent(new Event('visibilitychange'));
      expect(sc.pressed()).toEqual([]);
      visibility.mockRestore();
    });
  });

  describe('blur', () => {
    it('fires "up" and releases all keys', () => {
      const { sc, kb, handler, phases } = setup();

      sc.listen('A+S', handler, { phases: ['down', 'up'] });
      kb.down('KeyA');
      kb.down('KeyS');
      kb.blur();

      expect(phases()).toEqual(['down', 'up']);
      expect(sc.pressed()).toEqual([]);
    });
  });

  describe('registration', () => {
    it('throws when the same shortcut is registered twice for a phase in one context', () => {
      const { sc } = setup();

      sc.listen('Control+K', () => {});

      expect(() => sc.listen('k+ctrl', () => {})).toThrow(
        'Shortcut "k+ctrl" is already registered for "down" in the "default" context.',
      );
      expect(() => sc.listen('Control+K', () => {}, { phases: 'up' })).not.toThrow();
      expect(() => sc.listen('Control+K', () => {}, { context: 'modal' })).not.toThrow();
    });

    it('does not register anything when one of the phases is taken', () => {
      const { sc, kb, handler } = setup();

      sc.listen('A', () => {}, { phases: 'up' });
      expect(() => sc.listen('A', handler, { phases: ['down', 'up'] })).toThrow();

      kb.down('KeyA');
      expect(handler).not.toHaveBeenCalled();
    });

    it('requires a handler function', () => {
      const { sc } = setup();

      // @ts-expect-error -- runtime guard
      expect(() => sc.listen('A')).toThrow('has to be a function');
    });

    it('removes the shortcut with the returned function, which is safe to call twice', () => {
      const { sc, kb, handler } = setup();
      const off = sc.listen('A', handler);

      off();
      off();
      kb.down('KeyA');

      expect(handler).not.toHaveBeenCalled();
    });

    it('does not remove a shortcut registered again after the first one', () => {
      const { sc, kb, handler } = setup();
      const off = sc.listen('A', () => {});

      sc.unlisten('A');
      sc.listen('A', handler);
      off();
      kb.down('KeyA');

      expect(handler).toHaveBeenCalledTimes(1);
    });

    it('unlisten() ignores unknown shortcuts and contexts', () => {
      const { sc } = setup();

      expect(() => sc.unlisten('A', { context: 'nope' })).not.toThrow();
    });
  });

  describe('contexts', () => {
    it('runs shortcuts from active contexts only, in activation order', () => {
      const { sc, kb } = setup();
      const calls: string[] = [];

      sc.listen('A', () => calls.push('default'));
      sc.listen('A', () => calls.push('modal'), { context: 'modal' });
      sc.listen('A', () => calls.push('editor'), { context: 'editor' });

      kb.press('KeyA');
      sc.contexts.activate('modal', 'default');
      kb.press('KeyA');

      expect(calls).toEqual(['default', 'modal', 'default']);
    });

    it('reports and checks active contexts', () => {
      const { sc } = setup({ defaultContext: 'main' });

      expect(sc.contexts.active()).toEqual(['main']);
      sc.contexts.activate('modal', 'later', 'modal');
      expect(sc.contexts.active()).toEqual(['modal', 'later']);
      expect(sc.contexts.isActive('later')).toBe(true);
      expect(sc.contexts.isActive('main')).toBe(false);
    });

    it('rejects empty context names', () => {
      const { sc } = setup();

      expect(() => sc.contexts.activate('')).toThrow('non-empty string');
    });
  });

  describe('inputs', () => {
    function inDocument(element: HTMLElement) {
      document.body.append(element);
      return setup({ target: document });
    }

    it.each([
      ['input', () => document.createElement('input')],
      ['textarea', () => document.createElement('textarea')],
      ['select', () => document.createElement('select')],
      [
        'contenteditable',
        () => {
          const div = document.createElement('div');
          div.contentEditable = 'true';
          return div;
        },
      ],
    ])('ignores shortcuts while typing in %s', (_name, create) => {
      const element = create();
      const { sc, kb, handler } = inDocument(element);

      sc.listen('A', handler);
      kb.down('KeyA', {}, element);

      expect(handler).not.toHaveBeenCalled();
    });

    it('can allow a shortcut inside inputs', () => {
      const input = document.createElement('input');
      const { sc, kb, handler } = inDocument(input);

      sc.listen('Escape', handler, { ignoreInputs: false });
      kb.down('Escape', {}, input);

      expect(handler).toHaveBeenCalledTimes(1);
    });

    it('can disable the guard globally', () => {
      const input = document.createElement('input');
      document.body.append(input);
      const { sc, kb, handler } = setup({ target: document, ignoreInputs: false });

      sc.listen('A', handler);
      kb.down('KeyA', {}, input);

      expect(handler).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['while composing', { isComposing: true }],
      ['on the Enter that confirms the text in Safari', { keyCode: 229, key: 'Enter' }],
    ])('ignores IME composition even with ignoreInputs: false, %s', (_name, init) => {
      const input = document.createElement('input');
      const { sc, kb, handler } = inDocument(input);

      sc.listen('Enter', handler, { ignoreInputs: false });
      kb.down('Enter', init, input);
      kb.up('Enter', init, input);
      expect(handler).not.toHaveBeenCalled();

      kb.down('Enter', { key: 'Enter' }, input);
      expect(handler).toHaveBeenCalledTimes(1);
    });

    it('does not take a dead key for IME composition', () => {
      const input = document.createElement('input');
      const { sc, kb, handler } = inDocument(input);

      sc.listen('Alt+E', handler, { ignoreInputs: false });
      kb.down('AltLeft', {}, input);
      kb.down('KeyE', { keyCode: 229, key: 'Dead' }, input);
      expect(handler).toHaveBeenCalledTimes(1);
    });

    it('ignores shortcuts during IME composition', () => {
      const { sc, kb, handler } = setup();

      sc.listen('A', handler);
      kb.down('KeyA', { isComposing: true });

      expect(handler).not.toHaveBeenCalled();
    });
  });

  describe('preventDefault', () => {
    it('is off by default', () => {
      const { sc, kb } = setup();

      sc.listen('A', () => {});

      expect(kb.down('KeyA').defaultPrevented).toBe(false);
    });

    it('can be enabled globally or per shortcut', () => {
      const global = setup({ preventDefault: true });
      global.sc.listen('A', () => {});
      global.sc.listen('B', () => {}, { preventDefault: false });

      expect(global.kb.down('KeyA').defaultPrevented).toBe(true);
      expect(global.kb.down('KeyB').defaultPrevented).toBe(false);

      const local = setup();
      local.sc.listen('A', () => {}, { preventDefault: true });

      expect(local.kb.down('KeyA').defaultPrevented).toBe(true);
    });

    it('blocks the key repeats of a combination whose "down" it blocked, without a "press" handler', () => {
      const { sc, kb } = setup();

      sc.listen('Space', () => {}, { phases: ['down', 'up'], preventDefault: true });
      kb.down('Space');

      expect(kb.down('Space', { repeat: true }).defaultPrevented).toBe(true);
      expect(kb.down('Space', { repeat: true }).defaultPrevented).toBe(true);
    });

    it('leaves key repeats alone when the "down" was not blocked', () => {
      const { sc, kb } = setup();

      sc.listen('Space', () => {}, { phases: ['down', 'up'] });
      kb.down('Space');

      expect(kb.down('Space', { repeat: true }).defaultPrevented).toBe(false);
    });

    it('stops blocking repeats once the combination ends', () => {
      const { sc, kb } = setup();

      sc.listen('Space', () => {}, { preventDefault: true });
      kb.down('Space');
      kb.down('KeyQ'); // Q joins: Space ends, Space+Q has no shortcut

      expect(kb.down('KeyQ', { repeat: true }).defaultPrevented).toBe(false);
    });

    it('leaves unmatched keys alone', () => {
      const { sc, kb } = setup({ preventDefault: true });

      sc.listen('A', () => {});

      expect(kb.down('KeyB').defaultPrevented).toBe(false);
    });
  });

  describe('teardown', () => {
    it('stops firing after destroy(), which is safe to call twice', () => {
      const { sc, kb, handler } = setup();

      sc.listen('A', handler);
      sc.destroy();
      sc.destroy();
      kb.down('KeyA');

      expect(handler).not.toHaveBeenCalled();
    });

    it('stops firing when the signal aborts', () => {
      const controller = new AbortController();
      const { sc, kb, handler } = setup({ signal: controller.signal });

      sc.listen('A', handler);
      kb.press('KeyA');
      controller.abort();
      kb.press('KeyA');

      expect(handler).toHaveBeenCalledTimes(1);
    });

    it('never listens when the signal is already aborted', () => {
      const { sc, kb, handler } = setup({ signal: AbortSignal.abort() });

      sc.listen('A', handler);
      kb.down('KeyA');

      expect(handler).not.toHaveBeenCalled();
    });
  });

  describe('exact: false', () => {
    const run = { phases: ['down', 'press', 'up'], exact: false } as const;
    const calls = (handler: ReturnType<typeof vi.fn>) =>
      handler.mock.calls.map(([event, detail]) => `${detail.phase}:${event.type}`);

    it('fires while other keys are held, where an exact shortcut does not', () => {
      const { sc, kb, handler } = setup();
      const exact = vi.fn();

      sc.listen('Space', handler, run);
      sc.listen('Space', exact, { phases: ['down', 'up'] });
      kb.down('KeyW'); // running
      kb.down('Space');
      kb.down('Space', { repeat: true });
      kb.up('Space');
      kb.up('KeyW');

      expect(calls(handler)).toEqual(['down:keydown', 'press:keydown', 'up:keyup']);
      expect(exact).not.toHaveBeenCalled();
    });

    it('also fires on its own, next to an exact shortcut for the same key', () => {
      const { sc, kb, handler } = setup();
      const exact = vi.fn();

      sc.listen('Space', handler, { exact: false });
      sc.listen('Space', exact);
      kb.press('Space');

      expect(handler).toHaveBeenCalledOnce();
      expect(exact).toHaveBeenCalledOnce();
      expect(handler.mock.calls[0]![1]).toMatchObject({ shortcut: 'space', pattern: 'space' });
    });

    it('goes down with the last of its keys and up with the first one released', () => {
      const { sc, kb, handler } = setup();

      sc.listen('Shift+Space', handler, run);
      kb.down('KeyD');
      kb.down('Space');
      expect(calls(handler)).toEqual([]);
      kb.down('ShiftLeft');
      kb.down('KeyW'); // another key joins: still held, no new down
      kb.up('ShiftLeft');
      kb.down('ShiftLeft'); // back again: a new down
      expect(calls(handler)).toEqual(['down:keydown', 'up:keyup', 'down:keydown']);
      expect(handler.mock.calls[0]![1].shortcut).toBe('d+shift+space');
    });

    it('gets "up" from blur, with the blur event', () => {
      const { sc, kb, handler } = setup();

      sc.listen('Space', handler, run);
      kb.down('KeyW');
      kb.down('Space');
      kb.blur();

      expect(calls(handler)).toEqual(['down:keydown', 'up:blur']);
    });

    it('blocks key repeats with preventDefault, without a press handler', () => {
      const { sc, kb, handler } = setup();

      sc.listen('Space', handler, { exact: false, phases: ['down', 'up'], preventDefault: true });
      kb.down('KeyW');
      expect(kb.down('Space').defaultPrevented).toBe(true);
      expect(kb.down('Space', { repeat: true }).defaultPrevented).toBe(true);
      expect(kb.down('KeyW', { repeat: true }).defaultPrevented).toBe(false);
      expect(kb.up('Space').defaultPrevented).toBe(true);
    });

    it('follows contexts: no down while inactive, no up after leaving it', () => {
      const { sc, kb, handler } = setup();

      sc.listen('Space', handler, { ...run, context: 'match' });
      kb.down('Space');
      kb.up('Space');
      expect(handler).not.toHaveBeenCalled();

      sc.contexts.activate('match');
      kb.down('Space');
      sc.contexts.activate('paused');
      kb.up('Space');
      sc.contexts.activate('match');
      kb.down('Space');

      expect(calls(handler)).toEqual(['down:keydown', 'down:keydown']);
    });

    it('is removed by its unlisten function and by unlisten() with exact: false', () => {
      const { sc, kb, handler } = setup();
      const off = sc.listen('Space', handler, { exact: false });

      expect(sc.shortcuts()).toHaveLength(1);
      off();
      sc.listen('KeyJ' as string, handler, { exact: false });
      sc.unlisten('J');
      expect(sc.shortcuts()).toHaveLength(1);
      sc.unlisten('J', { exact: false });
      kb.press('Space');
      kb.press('KeyJ');

      expect(handler).not.toHaveBeenCalled();
      expect(sc.shortcuts()).toEqual([]);
    });

    it('does not take wildcards', () => {
      const { sc, handler } = setup();

      expect(() => sc.listen('Arrow*', handler, { exact: false })).toThrow(/wildcards/);
    });
  });
});
