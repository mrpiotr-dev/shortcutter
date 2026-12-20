/**
 * shortcutter/storage: keeps a keymap's changes between visits, and across tabs.
 *
 * A keymap (shortcutter/keymap) reports the user's changes as plain JSON (`overrides()`).
 * `persistKeymap` loads them from a storage when the app starts, saves them after every change,
 * and applies changes made in another tab. Storages for localStorage, IndexedDB and a URL of your
 * own server are included; anything with `load` and `save` works.
 *
 * @example
 * const keymap = createKeymap(shortcutter, commands);
 * persistKeymap(keymap, fromLocalStorage('my-app:shortcuts'));
 *
 * @module shortcutter/storage
 */
import type { Keymap, KeymapOverrides } from './keymap';

/** Where overrides are kept. `load` and `save` may return promises. */
export type KeymapStorage = {
  /** The overrides saved earlier, or `undefined` for none. */
  load(): KeymapOverrides | undefined | Promise<KeymapOverrides | undefined>;
  /** Saves the overrides; `{}` means nothing is customized. */
  save(overrides: KeymapOverrides): void | Promise<void>;
  /**
   * Calls `listener` when the saved overrides change elsewhere (another tab). Returns a function
   * that stops watching.
   */
  watch?(listener: (overrides: KeymapOverrides | undefined) => void): () => void;
  /** Saving takes a while (IndexedDB, the network): changes are then saved together, debounced. */
  slow?: boolean;
};

export type PersistOptions = {
  /**
   * Milliseconds to wait after a change before saving, so a burst of changes is saved once.
   * Defaults to 0 (at once) for a fast storage, 400 for a slow one.
   */
  debounce?: number;
  /**
   * Called when loading or saving fails, or when a saved shortcut cannot be applied (`id` is
   * then the command's). The other overrides still apply. A change that could not be saved is saved
   * with the next one, or at `flush()`. Defaults to `console.warn`.
   */
  onError?: (error: unknown, id?: string) => void;
};

export type Persistence = {
  /** Resolves once the saved overrides were loaded and applied. Never rejects. */
  ready: Promise<void>;
  /** Saves a pending change now, also one whose last save failed. */
  flush(): Promise<void>;
  /** Stops saving and watching. The keymap keeps its shortcuts. */
  stop(): void;
};

const isPromise = <T>(value: T | Promise<T>): value is Promise<T> =>
  typeof (value as Promise<T> | undefined)?.then === 'function';

/** Saved data is checked before use: an object of arrays of strings. */
function isOverrides(value: unknown): value is KeymapOverrides {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.values(value).every(
      (keys) => Array.isArray(keys) && keys.every((key) => typeof key === 'string'),
    )
  );
}

/** JSON from storage, or `undefined` if there is none or it is not overrides. */
function parse(raw: string | null | undefined): KeymapOverrides | undefined {
  if (!raw) return undefined;
  try {
    const value: unknown = JSON.parse(raw);

    return isOverrides(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Loads the overrides saved in `storage` into `keymap`, then saves every change the user makes.
 * A saved shortcut that `remap()` rejects (`'Control+/'`, `'mod+K'`) is skipped and reported to
 * `onError`; other key names are not checked, so a misspelled one applies and never fires.
 * Commands that are gone are ignored. Changes not saved yet, such as one made before loading
 * finished, are kept on top of the overrides that arrive, command by command.
 */
export function persistKeymap(
  keymap: Keymap,
  storage: KeymapStorage,
  options: PersistOptions = {},
): Persistence {
  const debounce = options.debounce ?? (storage.slow ? 400 : 0);
  const onError =
    options.onError ?? ((error: unknown) => console.warn('shortcutter/storage:', error));
  let applying = false;
  /** Whether the saved overrides are known (or could not be loaded). Nothing is saved before. */
  let loaded = false;
  let stopped = false;
  /** The overrides the storage is known to have. */
  let saved = JSON.stringify(keymap.overrides());
  /** The last ones given to it, perhaps still on their way. None after a failed save: try again. */
  let sent: string | undefined = saved;
  /** Counts overrides taken over from the storage: a save started before them is older news. */
  let applied = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending: Promise<void> = Promise.resolve();
  let saving = false;

  function set(id: string, keys: string[]): void {
    try {
      // `force`: the overrides were consistent when saved; a swap of two commands' keys applies in
      // any order.
      if (keys.length) keymap.remap(id, keys, { force: true });
      else keymap.disable(id);
    } catch (error) {
      onError(error, id);
    }
  }

  /** Takes over overrides from the storage, then puts the changes not saved yet back on top. */
  function apply(overrides: KeymapOverrides): void {
    const before = JSON.parse(saved) as KeymapOverrides;
    const now = keymap.overrides();
    const unsaved = keymap
      .commands()
      .filter(({ id }) => JSON.stringify(before[id]) !== JSON.stringify(now[id]));

    applying = true;
    try {
      keymap.reset();
      for (const { id } of keymap.commands()) if (overrides[id]) set(id, overrides[id]);
      sent = saved = JSON.stringify(keymap.overrides());
      applied++;
      for (const { id, keys } of unsaved) set(id, keys);
    } finally {
      applying = false;
    }
  }

  function write(json: string): Promise<void> | undefined {
    const before = applied;
    const done = () => {
      if (applied === before) saved = json;
    };
    const fail = (error: unknown) => {
      // It may have arrived all the same (a timeout), so whatever comes next is saved.
      if (sent === json) sent = undefined;
      onError(error);
    };

    try {
      const result = storage.save(JSON.parse(json) as KeymapOverrides);

      if (isPromise(result)) return result.then(done, fail);
      done();
    } catch (error) {
      fail(error);
    }
    return undefined;
  }

  function save(): Promise<void> {
    clearTimeout(timer);
    timer = undefined;

    const json = JSON.stringify(keymap.overrides());

    if (json === sent) return pending;
    sent = json;
    // Straight away, so a fast storage (localStorage) has it before this returns. Behind a save
    // that is still running, so an older one never lands last.
    const result = saving ? pending.then(() => write(json)) : write(json);

    if (result) {
      saving = true;
      pending = result;
      void result.then(() => {
        if (pending === result) saving = false;
      });
    }
    return pending;
  }

  function changed(): void {
    if (applying || stopped || !loaded) return;
    if (debounce > 0) {
      clearTimeout(timer);
      timer = setTimeout(() => void save(), debounce);
    } else {
      void save();
    }
  }

  const unsubscribe = keymap.subscribe(changed);

  const unwatch = storage.watch?.((overrides) => {
    if (stopped) return;
    loaded = true; // Newer than what load() is still fetching.
    apply(overrides ?? {});
    changed();
  });

  /** Loading finished, or failed: from now on changes are saved, starting with any made so far. */
  function start(overrides?: KeymapOverrides): void {
    if (stopped || loaded) return;
    loaded = true;
    if (isOverrides(overrides)) apply(overrides);
    void save();
  }

  function failed(error: unknown): void {
    onError(error);
    start();
  }

  // A synchronous storage (localStorage) applies right here, before the first key press; an
  // asynchronous one when its promise resolves.
  let ready: Promise<void>;

  try {
    const result = storage.load();

    if (isPromise(result)) {
      ready = result.then(start, failed);
    } else {
      start(result);
      ready = Promise.resolve();
    }
  } catch (error) {
    failed(error);
    ready = Promise.resolve();
  }

  return {
    ready,
    // Before loading finished, saving would overwrite overrides nobody has seen yet.
    flush: () => (loaded ? save() : ready.then(() => (loaded ? save() : undefined))),
    stop() {
      stopped = true;
      clearTimeout(timer);
      unsubscribe();
      unwatch?.();
    },
  };
}

/**
 * Overrides in `localStorage` under `key`, as JSON. Synchronous, so the saved shortcuts apply
 * before the first key press. Other tabs follow changes through the `storage` event. Without
 * `localStorage` (server rendering, a blocked storage) nothing is loaded or saved.
 */
export function fromLocalStorage(key = 'shortcutter:keymap'): KeymapStorage {
  const store = (): Storage | undefined => {
    try {
      return globalThis.localStorage;
    } catch {
      return undefined; // Access denied, e.g. third-party cookies blocked in an iframe.
    }
  };

  return {
    load: () => parse(store()?.getItem(key)),
    save(overrides) {
      const s = store();

      if (!s) return;
      // Nothing customized: nothing stored.
      if (Object.keys(overrides).length === 0) s.removeItem(key);
      else s.setItem(key, JSON.stringify(overrides));
    },
    watch(listener) {
      if (typeof window === 'undefined') return () => {};
      const onStorage = (event: StorageEvent) => {
        if (event.key === key || event.key === null) listener(parse(event.newValue));
      };

      window.addEventListener('storage', onStorage);
      return () => window.removeEventListener('storage', onStorage);
    },
  };
}

export type IndexedDBOptions = {
  /** Database name. Defaults to `'shortcutter'`. */
  database?: string;
  /** Key of the record. Defaults to `'keymap'`, one per keymap you persist. */
  key?: string;
};

/**
 * Overrides in IndexedDB (object store `keymaps` of `database`, under `key`). Other tabs follow
 * changes through a BroadcastChannel. Without IndexedDB nothing is loaded or saved.
 */
export function fromIndexedDB({
  database = 'shortcutter',
  key = 'keymap',
}: IndexedDBOptions = {}): KeymapStorage {
  const STORE = 'keymaps';
  let db: Promise<IDBDatabase | undefined> | undefined;
  const channelName = `shortcutter:${database}:${key}`;
  const channel =
    typeof BroadcastChannel === 'undefined' ? undefined : new BroadcastChannel(channelName);

  function open(): Promise<IDBDatabase | undefined> {
    db ??= new Promise((resolve) => {
      if (typeof indexedDB === 'undefined') return resolve(undefined);
      const request = indexedDB.open(database, 1);

      request.onupgradeneeded = () => request.result.createObjectStore(STORE);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(undefined);
    });
    return db;
  }

  /** One request on the object store; `undefined` without IndexedDB. */
  function run(mode: IDBTransactionMode, use: (store: IDBObjectStore) => IDBRequest) {
    return open().then(
      (database) =>
        new Promise<unknown>((resolve, reject) => {
          if (!database) return resolve(undefined);
          const request = use(database.transaction(STORE, mode).objectStore(STORE));

          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        }),
    );
  }

  return {
    slow: true,
    load: () =>
      run('readonly', (store) => store.get(key)).then((value) =>
        isOverrides(value) ? value : undefined,
      ),
    async save(overrides) {
      const empty = Object.keys(overrides).length === 0;

      await run('readwrite', (store) => (empty ? store.delete(key) : store.put(overrides, key)));
      channel?.postMessage(overrides);
    },
    watch(listener) {
      if (!channel) return () => {};
      const onMessage = (event: MessageEvent) =>
        listener(isOverrides(event.data) ? event.data : undefined);

      channel.addEventListener('message', onMessage);
      return () => channel.removeEventListener('message', onMessage);
    },
  };
}

export type URLOptions = {
  /** Extra request options for both requests: headers (an auth token), credentials, … */
  init?: RequestInit;
  /** The fetch to use. Defaults to the global `fetch`. */
  fetch?: typeof fetch;
};

/**
 * Overrides on your own server: `GET url` loads them (404 or an empty body: none saved), `PUT url`
 * with a JSON body saves them. For settings that follow the user to every device.
 */
export function fromURL(
  url: string,
  { init = {}, fetch: request = globalThis.fetch }: URLOptions = {},
): KeymapStorage {
  /** `init.headers` in any of its forms (object, pairs, Headers), over the default one. */
  const headers = (name: string, value: string) => {
    const result = new Headers(init.headers);

    if (!result.has(name)) result.set(name, value);
    return result;
  };

  return {
    slow: true,
    async load() {
      const response = await request(url, {
        ...init,
        method: 'GET',
        headers: headers('accept', 'application/json'),
      });

      if (response.status === 404) return undefined;
      if (!response.ok) throw new Error(`GET ${url}: ${response.status}`);
      return parse(await response.text());
    },
    async save(overrides) {
      const response = await request(url, {
        ...init,
        method: 'PUT',
        headers: headers('content-type', 'application/json'),
        body: JSON.stringify(overrides),
      });

      if (!response.ok) throw new Error(`PUT ${url}: ${response.status}`);
    },
  };
}
