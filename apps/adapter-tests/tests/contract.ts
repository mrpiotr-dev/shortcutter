/**
 * What every adapter has to do on a server-rendered page, checked with the same small app written in
 * each framework: a counter button, ControlOrMeta+K to open a panel, Escape in the panel to close it,
 * the held keys and the list of registered shortcuts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { commands } from 'vite-plus/test/browser';
import type { Shortcutter } from 'shortcutter';
import type { Framework } from './commands';

export type AppProps = {
  /** Called when ControlOrMeta+K opens the panel. */
  onopen: () => void;
  /** Called with the instance the app uses. */
  onshortcutter: (shortcutter: Shortcutter) => void;
};

export type Adapter = {
  /** Takes over the server's HTML in `container`. Returns unmount. */
  hydrate: (container: HTMLElement, props: AppProps) => () => void | Promise<void>;
  /** Renders into an empty `container`. Returns unmount. */
  mount: (container: HTMLElement, props: AppProps) => () => void | Promise<void>;
};

export function testAdapter(framework: Framework, adapter: Adapter) {
  let container: HTMLElement;
  let unmount: (() => void | Promise<void>) | undefined;
  let shortcutter: Shortcutter;
  const held = new Set<string>();
  const onopen = vi.fn();
  const props: AppProps = {
    onopen,
    onshortcutter(instance) {
      shortcutter = instance;
    },
  };

  const text = (selector: string) => container.querySelector(selector)?.textContent;
  const descriptions = () =>
    [...container.querySelectorAll('li')].map((item) => item.textContent).join(',');

  async function down(...codes: string[]) {
    for (const code of codes) {
      held.add(code);
      await commands.keyDown(code);
    }
  }

  async function up(...codes: string[]) {
    for (const code of codes) {
      held.delete(code);
      await commands.keyUp(code);
    }
  }

  const primary = () =>
    shortcutter.resolve('ControlOrMeta')[0] === 'meta' ? 'MetaLeft' : 'ControlLeft';

  async function openPanel() {
    await down(primary(), 'KeyK');
    await up('KeyK', primary());
  }

  async function serve() {
    container.innerHTML = await commands.renderOnServer(framework);
    // A new visit: Solid remembers on `window` that this page has been hydrated, and would render anew.
    Reflect.deleteProperty(window, '_$HY');
    // Frameworks that send a script along (Solid) need it to run before they hydrate.
    for (const inert of container.querySelectorAll('script')) {
      const script = document.createElement('script');
      script.textContent = inert.textContent;
      document.head.append(script);
      inert.remove();
    }
  }

  async function leave() {
    await unmount?.();
    unmount = undefined;
  }

  beforeEach(() => {
    window.focus();
    onopen.mockClear();
    container = document.createElement('div');
    document.body.append(container);
  });

  afterEach(async () => {
    await up(...held);
    await leave();
    container.remove();
    vi.restoreAllMocks();
  });

  describe(`${framework}: hydration`, () => {
    it('takes over the server HTML without a mismatch, and then the shortcuts work', async () => {
      const problems = [vi.spyOn(console, 'error'), vi.spyOn(console, 'warn')];

      await serve();
      const button = container.querySelector('button')!;
      expect([text('button'), text('p'), text('output'), descriptions()]).toEqual([
        'Clicked 0',
        'closed',
        '',
        '',
      ]);

      unmount = adapter.hydrate(container, props);
      await vi.waitFor(() => expect(descriptions()).toBe('Open the panel'));
      expect(container.querySelector('button')).toBe(button);
      expect(container.querySelectorAll('button')).toHaveLength(1);

      button.click();
      await vi.waitFor(() => expect(text('button')).toBe('Clicked 1'));

      await openPanel();
      await vi.waitFor(() => expect(text('p')).toBe('open'));
      expect(onopen).toHaveBeenCalledOnce();
      for (const problem of problems) expect(problem.mock.calls).toEqual([]);
    });

    it('hydrates when another part of the page already has shortcuts and keys held', async () => {
      // The adapters share one instance: mount once to get it, as an earlier island would.
      unmount = adapter.mount(container, props);
      await vi.waitFor(() => expect(descriptions()).toBe('Open the panel'));
      await leave();
      const stop = shortcutter.listen('F2', () => {}, { description: 'Rename' });
      const problems = [vi.spyOn(console, 'error'), vi.spyOn(console, 'warn')];

      try {
        container.innerHTML = '';
        await serve();
        const served = [...container.querySelectorAll('main, main *')];
        await down('ShiftLeft');
        unmount = adapter.hydrate(container, props);

        await vi.waitFor(() => expect(descriptions()).toBe('Rename,Open the panel'));
        expect(text('output')).toBe('shift');
        expect(served.filter((element) => !element.isConnected)).toEqual([]);
        for (const problem of problems) expect(problem.mock.calls).toEqual([]);

        await up('ShiftLeft');
        await vi.waitFor(() => expect(text('output')).toBe(''));
      } finally {
        stop();
      }
    });
  });

  describe(`${framework}: mounting again`, () => {
    it('leaves nothing behind on unmount, however often the app comes back', async () => {
      for (let visit = 1; visit <= 3; visit += 1) {
        unmount = adapter.mount(container, props);
        await vi.waitFor(() => expect(descriptions()).toBe('Open the panel'));
        await openPanel();
        await vi.waitFor(() => expect(descriptions()).toBe('Open the panel,Close the panel'));
        expect(onopen).toHaveBeenCalledTimes(visit);

        await leave();
        expect(shortcutter.shortcuts()).toEqual([]);
        await openPanel();
        expect(onopen).toHaveBeenCalledTimes(visit);
      }
    });

    it('registers a panel’s Escape each time it opens, also while typing in it', async () => {
      unmount = adapter.mount(container, props);
      await vi.waitFor(() => expect(descriptions()).toBe('Open the panel'));

      for (let time = 0; time < 3; time += 1) {
        await openPanel();
        await vi.waitFor(() => expect(text('p')).toBe('open'));
        container.querySelector('input')!.focus();
        await down('KeyA');
        await up('KeyA');
        expect(container.querySelector('input')!.value).toBe('a');

        await down('Escape');
        await up('Escape');
        await vi.waitFor(() => expect(text('p')).toBe('closed'));
        expect(descriptions()).toBe('Open the panel');
      }
    });

    it('does not run a shortcut again when the app comes back while its keys are held', async () => {
      unmount = adapter.mount(container, props);
      await vi.waitFor(() => expect(descriptions()).toBe('Open the panel'));
      await down(primary(), 'KeyK');
      expect(onopen).toHaveBeenCalledOnce();

      await leave();
      unmount = adapter.mount(container, props);
      await vi.waitFor(() => expect(descriptions()).toBe('Open the panel'));
      await down('KeyK');
      expect(onopen).toHaveBeenCalledOnce();

      await up('KeyK');
      await down('KeyK');
      expect(onopen).toHaveBeenCalledTimes(2);
    });
  });
}
