import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { createShortcutter } from '../src/index';
import { createKeymap, type KeymapOverrides } from '../src/keymap';
import {
  fromIndexedDB,
  fromLocalStorage,
  fromURL,
  persistKeymap,
  type KeymapStorage,
} from '../src/storage';
import { keyboard } from './keyboard';

function setup() {
  const target = new EventTarget();
  const sc = createShortcutter({ mac: false, target });
  const kb = keyboard(target);
  const undo = vi.fn();
  const palette = vi.fn();
  const keymap = createKeymap(sc, {
    undo: { keys: 'ControlOrMeta+Z', run: undo },
    palette: { keys: 'ControlOrMeta+K', run: palette },
    help: { keys: 'Shift+Slash', run: vi.fn() },
  });
  const chord = (...codes: string[]) => {
    for (const code of codes) kb.down(code);
    for (const code of [...codes].reverse()) kb.up(code);
  };

  return { keymap, chord, undo, palette };
}

/** A storage in memory: what was saved, and a way to fake another tab's change. */
function memory(initial?: KeymapOverrides, slow = false) {
  const saves: KeymapOverrides[] = [];
  let listener: ((o: KeymapOverrides | undefined) => void) | undefined;
  const storage: KeymapStorage = {
    slow,
    load: () => (slow ? Promise.resolve(initial) : initial),
    save: (overrides) => void saves.push(overrides),
    watch: (l) => ((listener = l), () => (listener = undefined)),
  };

  return { storage, saves, elsewhere: (o: KeymapOverrides) => listener?.(o) };
}

describe('persistKeymap', () => {
  it('applies saved overrides: remapped keys work, disabled commands are off', async () => {
    const { keymap, chord, undo, palette } = setup();
    const { storage } = memory({ undo: ['ControlOrMeta+U'], palette: [] });

    await persistKeymap(keymap, storage).ready;
    chord('ControlLeft', 'KeyU');
    chord('ControlLeft', 'KeyZ');
    chord('ControlLeft', 'KeyK');

    expect(undo).toHaveBeenCalledOnce();
    expect(palette).not.toHaveBeenCalled();
    expect(keymap.overrides()).toEqual({ undo: ['ControlOrMeta+U'], palette: [] });
  });

  it('saves every change at once for a fast storage, and nothing it already has', async () => {
    const { keymap } = setup();
    const { storage, saves } = memory({ undo: ['ControlOrMeta+U'] });

    await persistKeymap(keymap, storage).ready;
    expect(saves).toEqual([]); // loading is not a change

    keymap.remap('palette', 'ControlOrMeta+P');
    await Promise.resolve();
    keymap.reset('undo');
    await Promise.resolve();

    expect(saves).toEqual([
      { undo: ['ControlOrMeta+U'], palette: ['ControlOrMeta+P'] },
      { palette: ['ControlOrMeta+P'] },
    ]);
  });

  it('applies a swap of two commands’ keys in any order', async () => {
    const { keymap, chord, undo, palette } = setup();

    await persistKeymap(
      keymap,
      memory({ undo: ['ControlOrMeta+K'], palette: ['ControlOrMeta+Z'] }).storage,
    ).ready;
    chord('ControlLeft', 'KeyK');
    chord('ControlLeft', 'KeyZ');

    expect(undo).toHaveBeenCalledOnce();
    expect(palette).toHaveBeenCalledOnce();
  });

  it('skips saved shortcuts that no longer apply, reports them, and keeps the rest', async () => {
    const { keymap } = setup();
    const onError = vi.fn();
    // A character key (it has to be written Slash): such a shortcut always throws.
    const saved = {
      undo: ['ControlOrMeta+/'],
      palette: ['ControlOrMeta+P'],
      gone: ['ControlOrMeta+G'],
    };

    await persistKeymap(keymap, memory(saved).storage, { onError }).ready;

    expect(keymap.keys('undo')).toEqual(['ControlOrMeta+Z']);
    expect(keymap.keys('palette')).toEqual(['ControlOrMeta+P']);
    expect(onError).toHaveBeenCalledOnce();
    expect(onError.mock.calls[0]![1]).toBe('undo');
  });

  it('ignores saved data that is not overrides', async () => {
    const { keymap } = setup();
    const storage = {
      load: () => ({ undo: 'ControlOrMeta+U' }),
      save: vi.fn(),
    } as unknown as KeymapStorage;

    await persistKeymap(keymap, storage).ready;

    expect(keymap.overrides()).toEqual({});
  });

  it('keeps a change made before loading finished on top of the loaded overrides', async () => {
    const { keymap } = setup();
    const { storage, saves } = memory({ undo: ['ControlOrMeta+U'] }, true);
    const persisted = persistKeymap(keymap, storage, { debounce: 0 });

    keymap.remap('palette', 'ControlOrMeta+P');
    expect(saves).toEqual([]); // nothing is saved over overrides not loaded yet
    await persisted.flush();

    expect(saves).toEqual([{ undo: ['ControlOrMeta+U'], palette: ['ControlOrMeta+P'] }]);
    expect(keymap.overrides()).toEqual(saves[0]);
  });

  it('lets the early change win for the same command, and for the same keys', async () => {
    const { keymap } = setup();
    const { storage } = memory({ undo: ['ControlOrMeta+U'], help: ['ControlOrMeta+P'] }, true);
    const persisted = persistKeymap(keymap, storage);

    keymap.remap('undo', 'ControlOrMeta+P');
    await persisted.ready;

    expect(keymap.keys('undo')).toEqual(['ControlOrMeta+P']);
    expect(keymap.keys('help')).toEqual([]);
  });

  it('saves an early change when loading fails', async () => {
    const { keymap } = setup();
    const save = vi.fn();
    const onError = vi.fn();
    const storage = { load: () => Promise.reject(new Error('offline')), save };
    const persisted = persistKeymap(keymap, storage, { onError });

    keymap.disable('undo');
    await persisted.ready;

    expect(onError).toHaveBeenCalledOnce();
    expect(save.mock.calls).toEqual([[{ undo: [] }]]);
  });

  it('saves nothing when stopped before loading finished', async () => {
    const { keymap } = setup();
    const { storage, saves } = memory({ undo: [] }, true);
    const persisted = persistKeymap(keymap, storage);

    keymap.disable('palette');
    persisted.stop();
    await persisted.flush();

    expect(saves).toEqual([]);
  });

  it('keeps a change not saved yet when another tab saves', async () => {
    const { keymap } = setup();
    const { storage, saves, elsewhere } = memory({ help: [] }, true);
    const persisted = persistKeymap(keymap, storage);

    await persisted.ready;
    keymap.remap('palette', 'ControlOrMeta+P');
    keymap.reset('help');
    elsewhere({ help: [], undo: ['ControlOrMeta+U'] });
    await persisted.flush();

    expect(saves).toEqual([{ undo: ['ControlOrMeta+U'], palette: ['ControlOrMeta+P'] }]);
  });

  it('does not let a slower load undo what another tab saved meanwhile', async () => {
    const { keymap } = setup();
    const { storage, saves, elsewhere } = memory({ undo: [] }, true);
    const persisted = persistKeymap(keymap, storage);

    elsewhere({ palette: [] });
    await persisted.ready;

    expect(keymap.overrides()).toEqual({ palette: [] });
    expect(saves).toEqual([]);
  });

  it('runs slow saves one after another, also after one failed', async () => {
    const { keymap } = setup();
    const onError = vi.fn();
    const started: KeymapOverrides[] = [];
    const finish: { resolve: () => void; reject: (error: Error) => void }[] = [];
    const storage: KeymapStorage = {
      load: () => undefined,
      save: (overrides) => {
        started.push(overrides);
        return new Promise((resolve, reject) => finish.push({ resolve, reject }));
      },
    };
    const persisted = persistKeymap(keymap, storage, { onError });

    keymap.disable('undo');
    keymap.reset('undo');
    const flushed = persisted.flush();

    await Promise.resolve();
    expect(started).toEqual([{ undo: [] }]); // the second waits for the first
    finish[0]!.reject(new Error('offline'));
    await vi.waitFor(() => expect(started).toEqual([{ undo: [] }, {}]));
    finish[1]!.resolve();
    await flushed;

    expect(onError).toHaveBeenCalledOnce();
  });

  describe('after a failed save', () => {
    /** A storage whose saves settle by hand, and another tab. */
    function manual() {
      const started: KeymapOverrides[] = [];
      const finish: { resolve: () => void; reject: (error: Error) => void }[] = [];
      let listener: ((o: KeymapOverrides | undefined) => void) | undefined;
      const storage: KeymapStorage = {
        load: () => undefined,
        save: (overrides) => {
          started.push(overrides);
          return new Promise((resolve, reject) => finish.push({ resolve, reject }));
        },
        watch: (l) => ((listener = l), () => (listener = undefined)),
      };

      return { storage, started, finish, elsewhere: (o: KeymapOverrides) => listener?.(o) };
    }

    it('flush() saves the change again, and not once more after that', async () => {
      const { keymap } = setup();
      const onError = vi.fn();
      const { storage, started, finish } = manual();
      const persisted = persistKeymap(keymap, storage, { onError });

      keymap.disable('undo');
      finish[0]!.reject(new Error('offline'));
      await persisted.flush();
      expect(onError).toHaveBeenCalledOnce();

      const retried = persisted.flush();

      expect(started).toEqual([{ undo: [] }, { undo: [] }]);
      finish[1]!.resolve();
      await retried;
      await persisted.flush();
      expect(started).toHaveLength(2);
    });

    it('flush() saves again when a synchronous storage threw', async () => {
      const { keymap } = setup();
      const onError = vi.fn();
      const save = vi.fn().mockImplementationOnce(() => {
        throw new Error('quota');
      });
      const persisted = persistKeymap(keymap, { load: () => undefined, save }, { onError });

      keymap.disable('undo');
      expect(onError).toHaveBeenCalledOnce();
      await persisted.flush();
      await persisted.flush();

      expect(save.mock.calls).toEqual([[{ undo: [] }], [{ undo: [] }]]);
    });

    it('saves a change back to what was stored: the failed save may have arrived', async () => {
      const { keymap } = setup();
      const { storage, started, finish } = manual();
      const persisted = persistKeymap(keymap, storage, { onError: vi.fn() });

      keymap.disable('undo');
      finish[0]!.reject(new Error('timeout'));
      await persisted.flush();
      keymap.reset('undo');

      expect(started).toEqual([{ undo: [] }, {}]);
    });

    it('keeps the change when another tab saves, and saves both', async () => {
      const { keymap } = setup();
      const { storage, started, finish, elsewhere } = manual();
      const persisted = persistKeymap(keymap, storage, { onError: vi.fn() });

      keymap.disable('undo');
      finish[0]!.reject(new Error('offline'));
      await persisted.flush();
      elsewhere({ palette: [] });

      expect(keymap.overrides()).toEqual({ undo: [], palette: [] });
      expect(started[1]).toEqual({ undo: [], palette: [] });
    });

    it('keeps a change still being saved when another tab saves', async () => {
      const { keymap } = setup();
      const { storage, started, finish, elsewhere } = manual();
      const persisted = persistKeymap(keymap, storage);

      keymap.disable('undo');
      elsewhere({ palette: [] });
      expect(keymap.overrides()).toEqual({ undo: [], palette: [] });

      finish[0]!.resolve();
      await vi.waitFor(() => expect(started).toHaveLength(2));
      expect(started[1]).toEqual({ undo: [], palette: [] });

      // The first save finishing does not count as newer than the other tab's.
      finish[1]!.resolve();
      await persisted.flush();
      elsewhere({});
      expect(keymap.overrides()).toEqual({});
    });
  });

  describe('a slow storage', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('saves a burst of changes once, after the debounce, or at flush()', async () => {
      const { keymap } = setup();
      const { storage, saves } = memory(undefined, true);
      const persisted = persistKeymap(keymap, storage);

      await persisted.ready;
      keymap.remap('undo', 'ControlOrMeta+U');
      keymap.remap('palette', 'ControlOrMeta+P');
      await vi.advanceTimersByTimeAsync(399);
      expect(saves).toEqual([]);
      await vi.advanceTimersByTimeAsync(1);
      expect(saves).toEqual([{ undo: ['ControlOrMeta+U'], palette: ['ControlOrMeta+P'] }]);

      keymap.disable('help');
      await persisted.flush();
      expect(saves).toHaveLength(2);
    });
  });

  it('follows changes made elsewhere, without saving them back', async () => {
    const { keymap } = setup();
    const { storage, saves, elsewhere } = memory();

    await persistKeymap(keymap, storage).ready;
    elsewhere({ undo: ['ControlOrMeta+U'] });

    expect(keymap.keys('undo')).toEqual(['ControlOrMeta+U']);
    expect(saves).toEqual([]);
  });

  it('stops saving and watching after stop()', async () => {
    const { keymap } = setup();
    const { storage, saves, elsewhere } = memory();
    const persisted = persistKeymap(keymap, storage);

    await persisted.ready;
    persisted.stop();
    keymap.remap('undo', 'ControlOrMeta+U');
    elsewhere({ palette: [] });

    expect(saves).toEqual([]);
    expect(keymap.keys('palette')).toEqual(['ControlOrMeta+K']);
  });
});

describe('fromLocalStorage', () => {
  afterEach(() => localStorage.clear());

  it('saves JSON under its key, and removes it when nothing is customized', () => {
    const storage = fromLocalStorage('app:keys');

    void storage.save({ undo: ['ControlOrMeta+U'] });
    expect(JSON.parse(localStorage.getItem('app:keys')!)).toEqual({ undo: ['ControlOrMeta+U'] });
    expect(storage.load()).toEqual({ undo: ['ControlOrMeta+U'] });

    void storage.save({});
    expect(localStorage.getItem('app:keys')).toBeNull();
    expect(storage.load()).toBeUndefined();
  });

  it('loads nothing from broken or foreign data', () => {
    localStorage.setItem('app:keys', '{not json');
    expect(fromLocalStorage('app:keys').load()).toBeUndefined();
    localStorage.setItem('app:keys', '[1, 2]');
    expect(fromLocalStorage('app:keys').load()).toBeUndefined();
  });

  it('applies before the first key press: loading is synchronous', () => {
    const { keymap, chord, undo } = setup();

    localStorage.setItem('app:keys', JSON.stringify({ undo: ['ControlOrMeta+U'] }));
    persistKeymap(keymap, fromLocalStorage('app:keys'));
    chord('ControlLeft', 'KeyU'); // no await: already applied

    expect(undo).toHaveBeenCalledOnce();
  });

  it('hears other tabs through the storage event', () => {
    const listener = vi.fn();
    const stop = fromLocalStorage('app:keys').watch!(listener);

    window.dispatchEvent(
      new StorageEvent('storage', { key: 'app:keys', newValue: '{"palette":[]}' }),
    );
    window.dispatchEvent(new StorageEvent('storage', { key: 'other', newValue: '{}' }));
    stop();
    window.dispatchEvent(new StorageEvent('storage', { key: 'app:keys', newValue: '{}' }));

    expect(listener.mock.calls).toEqual([[{ palette: [] }]]);
  });
});

describe('fromURL', () => {
  const response = (status: number, body = '') =>
    ({ status, ok: status >= 200 && status < 300, text: () => Promise.resolve(body) }) as Response;

  it('loads with GET, none on 404, and saves with PUT and a JSON body', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(response(404))
      .mockResolvedValueOnce(response(200, '{"undo":["ControlOrMeta+U"]}'))
      .mockResolvedValueOnce(response(204));
    const storage = fromURL('/api/keys', {
      fetch,
      init: { credentials: 'include', headers: { authorization: 'Bearer t' } },
    });

    expect(await storage.load()).toBeUndefined();
    expect(await storage.load()).toEqual({ undo: ['ControlOrMeta+U'] });
    await storage.save({ palette: [] });

    const [url, init] = fetch.mock.calls[2]!;

    expect(url).toBe('/api/keys');
    expect(init).toMatchObject({
      method: 'PUT',
      body: '{"palette":[]}',
      credentials: 'include',
    });
    expect(Object.fromEntries(init.headers)).toEqual({
      'content-type': 'application/json',
      authorization: 'Bearer t',
    });
  });

  it.each([
    ['an object', { Authorization: 'Bearer t', Accept: 'application/vnd.app+json' }],
    [
      'pairs',
      [
        ['Authorization', 'Bearer t'],
        ['Accept', 'application/vnd.app+json'],
      ] as [string, string][],
    ],
    ['Headers', new Headers({ Authorization: 'Bearer t', Accept: 'application/vnd.app+json' })],
  ])('sends headers given as %s, which win over its own', async (_, headers) => {
    const fetch = vi.fn().mockResolvedValue(response(404));

    await fromURL('/api/keys', { fetch, init: { headers } }).load();

    const sent = fetch.mock.calls[0]![1].headers as Headers;

    expect(sent.get('accept')).toBe('application/vnd.app+json');
    expect(sent.get('authorization')).toBe('Bearer t');
  });

  it('reports a failed request to onError and keeps the defaults', async () => {
    const { keymap } = setup();
    const onError = vi.fn();
    const storage = fromURL('/api/keys', { fetch: vi.fn().mockResolvedValue(response(500)) });

    await persistKeymap(keymap, storage, { onError }).ready;

    expect(onError).toHaveBeenCalledOnce();
    expect(keymap.overrides()).toEqual({});
  });
});

describe('fromIndexedDB', () => {
  /** Just enough IndexedDB for one object store: open, get, put, delete. */
  function fakeIndexedDB() {
    const records = new Map<string, unknown>();
    const request = <T>(result: () => T) => {
      const r = { result: undefined as T, error: null, onsuccess: null as null | (() => void) };

      queueMicrotask(() => {
        r.result = result();
        r.onsuccess?.();
      });
      return r;
    };
    const store = {
      get: (key: string) => request(() => records.get(key)),
      put: (value: unknown, key: string) => request(() => void records.set(key, value)),
      delete: (key: string) => request(() => void records.delete(key)),
    };
    const db = { createObjectStore: vi.fn(), transaction: () => ({ objectStore: () => store }) };

    return {
      records,
      open: () => {
        const r = {
          result: db,
          onupgradeneeded: null as null | (() => void),
          onsuccess: null as null | (() => void),
        };

        queueMicrotask(() => {
          r.onupgradeneeded?.();
          r.onsuccess?.();
        });
        return r;
      },
    };
  }

  afterEach(() => vi.unstubAllGlobals());

  it('saves, loads and deletes a record, and tells other tabs', async () => {
    const fake = fakeIndexedDB();

    vi.stubGlobal('indexedDB', fake);
    const storage = fromIndexedDB({ database: 'app', key: 'main' });
    const other = fromIndexedDB({ database: 'app', key: 'main' });
    const heard = new Promise((resolve) => other.watch!(resolve));

    expect(storage.slow).toBe(true);
    await storage.save({ undo: ['ControlOrMeta+U'] });
    expect(await storage.load()).toEqual({ undo: ['ControlOrMeta+U'] });
    expect(await heard).toEqual({ undo: ['ControlOrMeta+U'] });

    await storage.save({});
    expect(fake.records.has('main')).toBe(false);
  });

  it('loads and saves nothing without IndexedDB', async () => {
    vi.stubGlobal('indexedDB', undefined);
    const storage = fromIndexedDB();

    await storage.save({ undo: [] });
    expect(await storage.load()).toBeUndefined();
  });
});
