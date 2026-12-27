import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { commands, server } from 'vite-plus/test/browser';
import { createShortcutter } from '../../src/index';
import { createKeymap } from '../../src/keymap';
import { recordShortcut } from '../../src/record';
import type { Shortcutter, ShortcutterOptions } from '../../src/index';

const { keyDown, keyUp } = commands;
const chromium = server.browser === 'chromium';

let sc: Shortcutter;
const held = new Set<string>();

function create(options?: ShortcutterOptions) {
  sc = createShortcutter(options);
  return sc;
}

async function down(...codes: string[]) {
  for (const code of codes) {
    held.add(code);
    await keyDown(code);
  }
}

async function up(...codes: string[]) {
  for (const code of codes) {
    held.delete(code);
    await keyUp(code);
  }
}

/** Presses the keys in order and releases them in reverse. */
async function press(...codes: string[]) {
  await down(...codes);
  await up(...codes.reverse());
}

/** The key ControlOrMeta stands for in this browser. */
const primary = () => (sc.resolve('ControlOrMeta')[0] === 'meta' ? 'MetaLeft' : 'ControlLeft');

function add<T extends HTMLElement>(html: string): T {
  document.body.insertAdjacentHTML('beforeend', html);
  return document.body.lastElementChild as T;
}

beforeEach(() => {
  window.focus();
});

afterEach(async () => {
  await up(...held);
  sc?.destroy();
  document.body.innerHTML = '';
});

describe('combinations', () => {
  it('fires down, press on repeat and up, from events the browser made', async () => {
    const seen: string[] = [];

    create().listen(
      'ControlOrMeta+K',
      (event, { phase }) => {
        expect(event.isTrusted).toBe(true);
        seen.push(phase);
      },
      { phases: ['down', 'press', 'up'], preventDefault: true },
    );

    await down(primary(), 'KeyK', 'KeyK', 'KeyK');
    expect(seen).toEqual(['down', 'press', 'press']);

    await up('KeyK', primary());
    expect(seen).toEqual(['down', 'press', 'press', 'up']);
    expect(sc.pressed()).toEqual([]);
  });

  it('resolves ControlOrMeta for the system the browser runs on', () => {
    create();
    expect(sc.resolve('ControlOrMeta')).toEqual([
      navigator.platform.startsWith('Mac') ? 'meta' : 'control',
    ]);
  });

  it('matches punctuation, arrows and Space by the physical key', async () => {
    const seen: string[] = [];

    create();
    for (const shortcut of ['Shift+Slash', 'ArrowDown', 'Shift+Space', 'Alt+Digit1'] as const) {
      sc.listen(shortcut, () => seen.push(shortcut), { preventDefault: true });
    }

    await press('ShiftLeft', 'Slash');
    await press('ArrowDown');
    await press('ShiftRight', 'Space');
    await press('AltLeft', 'Digit1');
    expect(seen).toEqual(['Shift+Slash', 'ArrowDown', 'Shift+Space', 'Alt+Digit1']);
  });
});

describe('typing', () => {
  const fields = {
    input: '<input />',
    textarea: '<textarea></textarea>',
    contenteditable: '<div contenteditable="true"></div>',
  };

  for (const [name, html] of Object.entries(fields)) {
    it(`leaves typing in ${name} alone, and the text arrives`, async () => {
      const handler = vi.fn();
      const field = add(html);

      create({ preventDefault: true }).listen('K', handler);
      field.focus();
      await press('KeyK');

      expect((field as HTMLInputElement).value ?? field.textContent).toBe('k');
      expect(handler).not.toHaveBeenCalled();

      field.blur();
      await press('KeyK');
      expect(handler).toHaveBeenCalledOnce();
    });
  }

  it('sees an input inside a shadow root', async () => {
    const handler = vi.fn();
    const root = add('<div></div>').attachShadow({ mode: 'open' });

    root.innerHTML = '<input />';
    create().listen('K', handler);
    root.querySelector('input')!.focus();
    await press('KeyK');

    expect(root.querySelector('input')!.value).toBe('k');
    expect(handler).not.toHaveBeenCalled();
  });

  it('preventDefault keeps the character and its repeats out of the field', async () => {
    const field = add<HTMLInputElement>('<input />');

    create().listen('K', () => {}, { ignoreInputs: false, preventDefault: true });
    field.focus();
    await down('KeyK', 'KeyK', 'KeyK');
    await up('KeyK');
    await press('KeyJ');

    expect(field.value).toBe('j');
  });
});

describe('focus', () => {
  it('releases the held keys when the focus moves into an iframe, and works again after', async () => {
    const seen: string[] = [];
    const frame = add<HTMLIFrameElement>('<iframe srcdoc="<input>"></iframe>');

    await new Promise((resolve) => frame.addEventListener('load', resolve, { once: true }));
    create().listen('Shift+K', (_event, { phase }) => seen.push(phase), { phases: ['down', 'up'] });

    await down('ShiftLeft', 'KeyK');
    frame.contentDocument!.querySelector('input')!.focus();
    await vi.waitFor(() => expect(sc.pressed()).toEqual([]));
    expect(seen).toEqual(['down', 'up']);

    // Released where the page cannot see it.
    await up('KeyK', 'ShiftLeft');
    frame.blur();
    window.focus();
    await press('ShiftLeft', 'KeyK');
    expect(seen).toEqual(['down', 'up', 'down', 'up']);
  });

  it('closes the inner of two modal dialogs first, with one Escape each', async () => {
    const outer = add<HTMLDialogElement>('<dialog><button>a</button></dialog>');
    const inner = add<HTMLDialogElement>('<dialog><button>b</button></dialog>');

    create();
    sc.listen('Escape', () => outer.close(), { context: 'outer', preventDefault: true });
    sc.listen(
      'Escape',
      () => {
        inner.close();
        sc.contexts.activate('outer');
      },
      { context: 'inner', preventDefault: true },
    );
    outer.showModal();
    inner.showModal();
    sc.contexts.activate('inner');

    await press('Escape');
    expect([outer.open, inner.open]).toEqual([true, false]);

    await press('Escape');
    expect([outer.open, inner.open]).toEqual([false, false]);
  });
});

describe('changing shortcuts', () => {
  it('stops at once when a shortcut is removed while its keys are held', async () => {
    const handler = vi.fn();
    const stop = create().listen('Shift+K', handler, { phases: ['down', 'press', 'up'] });

    await down('ShiftLeft', 'KeyK');
    stop();
    await down('KeyK');
    await up('KeyK', 'ShiftLeft');
    expect(handler).toHaveBeenCalledOnce();
  });

  it('records a shortcut the user presses and remaps a command to it', async () => {
    const run = vi.fn();
    const keymap = createKeymap(create(), { save: { keys: 'ControlOrMeta+S', run } });
    const recording = recordShortcut(sc);

    await press(primary(), 'ShiftLeft', 'KeyY');
    const shortcut = await recording;
    expect(shortcut).toBe('ControlOrMeta+Shift+Y');
    expect(run).not.toHaveBeenCalled();

    keymap.remap('save', shortcut!);
    await press(primary(), 'ShiftLeft', 'KeyY');
    expect(run).toHaveBeenCalledOnce();
  });
});

describe.runIf(chromium)('layouts and input methods (Chromium only)', () => {
  it('follows the physical key by default and the printed letter with match: "key"', async () => {
    const byCode = vi.fn();
    const byKey = vi.fn();

    create().listen('Q', byCode);
    const other = createShortcutter({ match: 'key' });
    other.listen('A', byKey);

    // The key right of Tab prints "a" on AZERTY.
    await commands.layoutKey('KeyQ', 'a');
    expect(byCode).toHaveBeenCalledOnce();
    expect(byKey).toHaveBeenCalledOnce();
    other.destroy();
  });

  it('skips keys pressed while an input method composes text, and marks them for the rest', async () => {
    const guarded = vi.fn();
    const composing: boolean[] = [];
    const field = add<HTMLInputElement>('<input />');

    create().listen('Enter', guarded);
    // Without the guard the handler runs, and can tell this Enter from one that submits.
    sc.listen('Enter', (event) => composing.push((event as KeyboardEvent).isComposing), {
      context: 'chat',
      ignoreInputs: false,
    });
    sc.contexts.activate('default', 'chat');
    field.focus();
    await commands.insertComposition('に');
    await press('Enter');

    expect(field.value).toContain('に');
    expect(guarded).not.toHaveBeenCalled();
    expect(composing).toEqual([true]);
  });
});
