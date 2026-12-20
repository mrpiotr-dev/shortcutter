// Notes' keyboard settings, the Settings example (/examples/settings/).
//
// What shortcutter does here:
// - shortcutter/keymap declares the commands as data, remaps them, turns them off and reports
//   conflicts, including keys the browser keeps for itself (reserved());
// - shortcutter/record captures a new shortcut from the keyboard, showing the keys live;
// - shortcutter/storage saves every change in localStorage and loads it back on the next visit,
//   and other open tabs follow;
// - the note field is an `editor` context: there, single-key commands type, ⌘B still makes bold.

import { createShortcutter, type ShortcutHandler, type Shortcutter } from 'shortcutter';
import {
  createKeymap,
  KeymapConflictError,
  type Keymap,
  type KeymapConflict,
} from 'shortcutter/keymap';
import { formatShortcut } from 'shortcutter/format';
import { recordShortcut } from 'shortcutter/record';
import { fromLocalStorage, persistKeymap, type Persistence } from 'shortcutter/storage';
import { keycaps, mac } from '../keycaps';

/** Where the changed shortcuts are kept. Listed on the privacy page. */
export const STORAGE_KEY = 'shortcutter:settings-example';

type Id = 'palette' | 'search' | 'newNote' | 'pin' | 'bold' | 'italic' | 'save' | 'help';

export type SettingsState = { context: string; last: string; recording: boolean };
export type SettingsOptions = { onOpen: () => void; onQuit: () => void };

export function createSettings(stage: HTMLElement, options: SettingsOptions) {
  const listeners = new Set<(state: SettingsState) => void>();
  const root = document.createElement('div');

  root.className = 'set';
  root.innerHTML = `
    <section class="set-table" aria-label="Keyboard shortcuts">
      <p class="set-head"><span>Command</span><span>Keys</span><span></span></p>
      <ol data-rows></ol>
      <p class="set-foot"><button type="button" class="set-button" data-reset-all>Reset all</button><span data-saved></span></p>
    </section>
    <section class="set-try" aria-label="Try your keys">
      <p class="set-head"><span>Try your keys</span></p>
      <textarea data-note aria-label="Note" spellcheck="false"></textarea>
      <ol class="set-log" data-log aria-live="polite"></ol>
    </section>`;
  stage.append(root);

  const q = <T extends Element>(selector: string) => root.querySelector<T>(selector)!;
  const note = q<HTMLTextAreaElement>('[data-note]');

  // The hint in the note, with the platform's label: ⌘B on a Mac, Ctrl+B elsewhere.
  note.value = `Click here and type: N and P just type. ${formatShortcut('ControlOrMeta+B', { mac })} makes bold.`;
  let last = 'Ready';
  let recordingId: Id | undefined;
  let recordingKeys: string[] = [];
  let problem:
    | { id: Id; text: string; shortcut?: string; conflicts?: KeymapConflict[] }
    | undefined;
  let cursor = 0;
  let persisted: Persistence | undefined;
  let stopRecording: AbortController | undefined;

  /* ---------- The app's commands, as data ---------- */

  const keys: Shortcutter = createShortcutter({ target: stage, mac, match: 'key' });

  const ran =
    (description: string, effect?: () => void): ShortcutHandler =>
    (_event, detail) => {
      effect?.();
      log(detail.shortcut, description);
    };

  function wrap(marker: string): void {
    const { selectionStart: a, selectionEnd: b, value } = note;

    note.value = value.slice(0, a) + marker + value.slice(a, b) + marker + value.slice(b);
    note.setSelectionRange(a + marker.length, b + marker.length);
  }

  const keymap: Keymap<Id> = createKeymap(
    keys,
    {
      palette: {
        keys: 'ControlOrMeta+K',
        description: 'Command palette',
        run: ran('Command palette'),
        preventDefault: true,
        ignoreInputs: false,
      },
      search: {
        keys: 'Slash',
        description: 'Search notes',
        run: ran('Search notes'),
        preventDefault: true,
      },
      newNote: { keys: 'N', description: 'New note', run: ran('New note') },
      pin: { keys: 'P', description: 'Pin the note', run: ran('Pin the note') },
      bold: {
        keys: 'ControlOrMeta+B',
        description: 'Bold',
        context: 'editor',
        run: ran('Bold', () => wrap('**')),
        preventDefault: true,
        ignoreInputs: false,
      },
      italic: {
        keys: 'ControlOrMeta+I',
        description: 'Italic',
        context: 'editor',
        run: ran('Italic', () => wrap('_')),
        preventDefault: true,
        ignoreInputs: false,
      },
      save: {
        keys: 'ControlOrMeta+S',
        description: 'Save',
        run: ran('Saved'),
        preventDefault: true,
        ignoreInputs: false,
      },
      help: {
        keys: 'Shift+Slash',
        description: 'Keyboard shortcuts',
        run: ran('Keyboard shortcuts'),
      },
    },
    // The global commands work everywhere, so they clash with the editor's too.
    { context: 'global', overlaps: (a, b) => a === b || a === 'global' || b === 'global' },
  );

  // Moving around the settings: arrows, Enter to change, Delete to turn off. The note field is
  // the editor context, the rest of the screen the settings.
  keys.contexts.activate('preview');
  keys.listen('Enter', () => options.onOpen(), {
    context: 'preview',
    preventDefault: true,
    description: 'Open the settings',
  });
  keys.listen('Space', () => options.onOpen(), {
    context: 'preview',
    preventDefault: true,
    description: 'Open the settings',
  });
  const settings = { context: 'settings', preventDefault: true } as const;

  keys.listen('ArrowDown', () => moveCursor(1), {
    ...settings,
    phases: ['down', 'press'],
    description: 'Next command',
  });
  keys.listen('ArrowUp', () => moveCursor(-1), {
    ...settings,
    phases: ['down', 'press'],
    description: 'Previous command',
  });
  keys.listen('Enter', () => void change(ids()[cursor]!), {
    ...settings,
    description: 'Change its shortcut',
  });
  keys.listen('Delete', () => toggle(ids()[cursor]!), {
    ...settings,
    description: 'Turn it off or on',
  });
  keys.listen('Backspace', () => toggle(ids()[cursor]!), {
    ...settings,
    description: 'Turn it off or on',
  });
  keys.listen('Escape', () => escape(), { ...settings, description: 'Quit' });
  keys.listen('Escape', () => leaveNote(), {
    context: 'editor',
    ignoreInputs: false,
    preventDefault: true, // the browser would close the dialog
    description: 'Leave the note',
  });

  note.addEventListener('focus', () => {
    keys.contexts.activate('global', 'editor');
    render();
  });
  note.addEventListener('blur', () => {
    if (keys.contexts.isActive('editor')) keys.contexts.activate('global', 'settings');
    render();
  });

  const ids = () => keymap.commands().map((c) => c.id);

  /* ---------- Changing a shortcut ---------- */

  async function change(id: Id): Promise<void> {
    if (recordingId) return;
    // Out of the note first: recording puts back the contexts it started with.
    if (document.activeElement === note) leaveNote();
    problem = undefined;
    recordingId = id;
    recordingKeys = [];
    last = 'Recording: press the new keys, Esc cancels';
    stopRecording = new AbortController();
    render();

    // While recording, no other shortcut runs: pressing ⌘K records ⌘K instead of opening the palette.
    const shortcut = await recordShortcut(keys, {
      signal: stopRecording.signal,
      onKeys: (held) => {
        recordingKeys = held;
        render();
      },
    });

    recordingId = undefined;
    if (shortcut) apply(id, shortcut);
    else last = 'Cancelled';
    stage.focus({ preventScroll: true });
    render();
  }

  function apply(id: Id, shortcut: string): void {
    // Keys the browser or the OS keeps for itself: a shortcut there would never fire.
    const reserved = keymap.reserved(shortcut);

    if (reserved) {
      problem = { id, text: `The browser keeps it: ${reserved.toLowerCase()}.` };
      last = 'Not changed';
      return;
    }
    try {
      keymap.remap(id, shortcut);
      problem = undefined;
      last = `${describe(id)}: changed`;
    } catch (error) {
      if (!(error instanceof KeymapConflictError)) throw error;
      const other = error.conflicts[0];

      problem = {
        id,
        shortcut,
        conflicts: error.conflicts,
        text: `Already used by ${other?.description ?? other?.command ?? 'another shortcut'}.`,
      };
      last = 'Conflict';
    }
  }

  /** The other commands lose the shortcut, also in a context that only overlaps; then it is ours. */
  function replace(id: Id, shortcut: string, conflicts: KeymapConflict[]): void {
    for (const conflict of conflicts) {
      const other = conflict.command as Id;
      const rest = keymap.keys(other).filter((key) => key !== conflict.shortcut);

      if (rest.length) keymap.remap(other, rest, { force: true });
      else keymap.disable(other);
    }
    apply(id, shortcut);
  }

  function toggle(id: Id): void {
    const entry = keymap.commands().find((c) => c.id === id)!;

    if (entry.keys.length) {
      keymap.disable(id);
      last = `${describe(id)}: off`;
    } else {
      keymap.reset(id);
      last = `${describe(id)}: back on`;
    }
    problem = undefined;
    render();
  }

  function reset(id?: Id): void {
    keymap.reset(id);
    problem = undefined;
    last = id ? `${describe(id)}: default keys` : 'All back to the defaults';
    render();
  }

  const describe = (id: Id) => keymap.commands().find((c) => c.id === id)!.description!;

  function moveCursor(by: number): void {
    cursor = Math.max(0, Math.min(ids().length - 1, cursor + by));
    render();
  }

  function escape(): void {
    if (problem) {
      problem = undefined;
      render();
    } else options.onQuit();
  }

  function leaveNote(): void {
    note.blur();
    stage.focus({ preventScroll: true });
  }

  /* ---------- The log: what the keys just ran ---------- */

  const logged: { shortcut: string; text: string }[] = [];

  function log(shortcut: string, text: string): void {
    logged.unshift({ shortcut, text });
    logged.length = Math.min(logged.length, 6);
    last = text;
    render();
  }

  /* ---------- Drawing ---------- */

  function row(entry: ReturnType<typeof keymap.commands>[number], index: number): HTMLLIElement {
    const li = document.createElement('li');
    const name = document.createElement('span');
    const shortcuts = document.createElement('span');
    const actions = document.createElement('span');
    const id = entry.id;

    li.className = 'set-row';
    li.toggleAttribute('data-cursor', index === cursor && keys.contexts.isActive('settings'));
    li.toggleAttribute('data-customized', entry.customized);
    name.className = 'set-name';
    name.textContent = entry.description ?? id;
    if (entry.context !== 'global')
      name.append(
        Object.assign(document.createElement('small'), { textContent: ` in the ${entry.context}` }),
      );
    shortcuts.className = 'set-keys';
    if (recordingId === id) {
      shortcuts.append(recordingKeys.length ? keycaps(recordingKeys) : 'Press the keys…');
      li.setAttribute('data-recording', '');
    } else if (entry.keys.length) {
      entry.keys.forEach((k, i) => {
        if (i > 0) shortcuts.append(' or ');
        shortcuts.append(keycaps(k));
      });
    } else {
      shortcuts.append(Object.assign(document.createElement('em'), { textContent: 'Off' }));
    }
    actions.className = 'set-actions';
    const button = (label: string, run: () => void) => {
      const b = document.createElement('button');

      b.type = 'button';
      b.className = 'set-button';
      b.textContent = label;
      b.addEventListener('mousedown', (e) => e.preventDefault());
      b.addEventListener('click', run);
      return b;
    };

    actions.append(
      button(recordingId === id ? 'Cancel' : 'Change', () =>
        recordingId === id ? stopRecording?.abort() : void change(id),
      ),
      button(entry.keys.length ? 'Off' : 'On', () => toggle(id)),
      ...(entry.customized ? [button('Reset', () => reset(id))] : []),
    );
    li.append(name, shortcuts, actions);

    if (problem?.id === id) {
      const message = document.createElement('p');

      message.className = 'set-problem';
      message.append(problem.text);
      // Keys of this screen itself (the arrows, Enter) belong to no command: nothing to replace.
      const { conflicts, shortcut } = problem;

      if (conflicts?.every((c) => c.command) && shortcut) {
        message.append(
          ' ',
          button('Replace', () => {
            replace(id, shortcut, conflicts);
            render();
          }),
          button('Cancel', () => {
            problem = undefined;
            render();
          }),
        );
      }
      li.append(message);
    }
    return li;
  }

  function render(): void {
    const entries = keymap.commands();

    q('[data-rows]').replaceChildren(...entries.map(row));
    q('[data-log]').replaceChildren(
      ...logged.map(({ shortcut, text }, i) => {
        const li = document.createElement('li');

        li.toggleAttribute('data-new', i === 0);
        li.append(keycaps(shortcut), ' ', text);
        return li;
      }),
      ...(logged.length
        ? []
        : [
            Object.assign(document.createElement('li'), {
              className: 'set-empty',
              textContent: 'Press a shortcut: it shows up here.',
            }),
          ]),
    );
    q('[data-saved]').textContent = persisted
      ? entries.some((e) => e.customized)
        ? 'Saved in this browser'
        : 'Defaults: nothing saved'
      : 'Preview: nothing is saved';
    const state = snapshot();

    listeners.forEach((listener) => listener(state));
  }

  function snapshot(): SettingsState {
    return { context: keys.contexts.active().join(', '), last, recording: Boolean(recordingId) };
  }

  q('[data-reset-all]').addEventListener('mousedown', (e) => e.preventDefault());
  q('[data-reset-all]').addEventListener('click', () => reset());
  keymap.subscribe(render);
  keys.watch(render);

  /* ---------- The preview: an autopilot changes things, saving nothing ---------- */

  type Step = { label: string; keys?: string; run: () => void };
  let autopilot: ReturnType<typeof setTimeout> | undefined;

  const STEPS: Step[] = [
    {
      label: 'Command palette',
      keys: 'ControlOrMeta+K',
      run: () => log('ControlOrMeta+K', 'Command palette'),
    },
    {
      label: 'Change: Command palette',
      run: () => ((recordingId = 'palette'), (recordingKeys = []), render()),
    },
    {
      label: 'Recording…',
      keys: 'ControlOrMeta+Shift+P',
      run: () => ((recordingKeys = keys.resolve('ControlOrMeta+Shift+P')), render()),
    },
    {
      label: 'Command palette: changed',
      run: () => ((recordingId = undefined), apply('palette', 'ControlOrMeta+Shift+P'), render()),
    },
    {
      label: 'Command palette',
      keys: 'ControlOrMeta+Shift+P',
      run: () => log('ControlOrMeta+Shift+P', 'Command palette'),
    },
    { label: 'New note: off', run: () => toggle('newNote') },
    { label: 'Pin the note on ⌘S?', run: () => (apply('pin', 'ControlOrMeta+S'), render()) },
    {
      label: 'Replace: Save loses it',
      run: () => (replace('pin', 'ControlOrMeta+S', problem?.conflicts ?? []), render()),
    },
    { label: 'All back to the defaults', run: () => reset() },
  ];

  function startPreview(onStep: (label: string, keys?: string) => void): void {
    stopPreview();
    persisted?.stop();
    persisted = undefined;
    keymap.reset();
    logged.length = 0;
    problem = undefined;
    keys.contexts.activate('preview');
    render();
    let i = 0;
    const next = () => {
      const step = STEPS[i % STEPS.length]!;

      step.run();
      onStep(step.label, step.keys);
      i++;
      autopilot = setTimeout(next, 1300);
    };

    autopilot = setTimeout(next, 700);
  }

  function stopPreview(): void {
    clearTimeout(autopilot);
    recordingId = undefined;
  }

  /** The real thing: what you change is saved, and the last visit's changes come back. */
  function startUsing(): void {
    stopPreview();
    keymap.reset();
    logged.length = 0;
    problem = undefined;
    cursor = 0;
    persisted = persistKeymap(keymap, fromLocalStorage(STORAGE_KEY));
    keys.contexts.activate('global', 'settings');
    last = 'Ready';
    render();
  }

  function stopUsing(): void {
    stopRecording?.abort();
    persisted?.stop();
    persisted = undefined;
  }

  render();

  return {
    keys,
    onChange(listener: (state: SettingsState) => void) {
      listeners.add(listener);
      listener(snapshot());
    },
    startPreview,
    startUsing,
    stopUsing,
  };
}
