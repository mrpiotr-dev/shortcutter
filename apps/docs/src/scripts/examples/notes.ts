// Notes: a small notes app whose shortcuts you can change, the Settings example
// (/examples/settings/).
//
// What shortcutter does here:
// - shortcutter/keymap declares the app's commands as data, remaps them, turns them off and
//   reports conflicts, including keys the browser keeps for itself (reserved());
// - shortcutter/record captures a new shortcut from the keyboard, showing the keys live;
// - shortcutter/storage saves every change in localStorage and loads it back on the next visit,
//   and other open tabs follow;
// - the note is an `editor` context: there, single-key commands type, ⌘B still makes bold.

import { createShortcutter, type ShortcutHandler, type Shortcutter } from 'shortcutter';
import {
  createKeymap,
  KeymapConflictError,
  type Keymap,
  type KeymapConflict,
} from 'shortcutter/keymap';
import { recordShortcut } from 'shortcutter/record';
import { fromLocalStorage, persistKeymap, type Persistence } from 'shortcutter/storage';
import { keycaps, mac } from '../keycaps';

/** Where the changed shortcuts are kept. Listed on the privacy page. */
export const STORAGE_KEY = 'shortcutter:settings-example';

type Id = 'newNote' | 'search' | 'pin' | 'bold' | 'italic' | 'shortcuts';

type Note = {
  id: number;
  title: string;
  /** The start of the second line, for the list. */
  more: string;
  html: string;
  pinned: boolean;
};

/** The text of a note, without its formatting. */
const plain = (html: string) =>
  new DOMParser().parseFromString(html, 'text/html').body.textContent ?? '';

function notebook(): Note[] {
  const note = (id: number, title: string, lines: string[], pinned = false): Note => ({
    id,
    title,
    more: plain(lines[0]!),
    html: [title, ...lines].map((line) => `<div>${line}</div>`).join(''),
    pinned,
  });

  return [
    note(
      1,
      'Poster ideas',
      ['Two shapes, <b>one colour</b>.', 'Try the red on the warm paper.'],
      true,
    ),
    note(2, 'Shopping list', ['Bread, lemons, coffee', 'Something for <i>Thursday</i>']),
    note(3, 'Books to borrow', ['Grids and Colour', 'The one about lighthouses']),
    note(4, 'Train times', ['08:12 from platform 2', 'Back at 17:40']),
  ];
}

export type NotesState = {
  context: string;
  count: number;
  /** The shortcut settings are showing, and what they are doing. */
  settings: boolean;
  recording: boolean;
  problem: boolean;
  /** What the player has done so far: the page hints at the next thing. */
  made: boolean;
  /** The command changed last, with its keys, and whether the new keys were used since. */
  changed?: { description: string; keys: string; inNote: boolean; tried: boolean };
  newNoteKeys?: string;
  settingsKeys?: string;
};
export type NotesOptions = {
  onOpen: () => void;
  onQuit: () => void;
  onSettings: (open: boolean) => void;
};

export function createNotes(stage: HTMLElement, options: NotesOptions) {
  const listeners = new Set<(state: NotesState) => void>();
  const root = document.createElement('div');

  root.className = 'notes';
  root.innerHTML = `
    <section class="notes-list" aria-label="Notes">
      <label class="mail-search"><span aria-hidden="true">/</span><input type="search" placeholder="Search notes" aria-label="Search notes" data-search /></label>
      <ul data-notes></ul>
    </section>
    <div class="note-body" data-body contenteditable="true" role="textbox" aria-multiline="true" aria-label="Note" spellcheck="false"></div>
    <section class="set" aria-label="Keyboard shortcuts" data-settings hidden>
      <p class="set-head">Keyboard shortcuts</p>
      <ol data-rows></ol>
      <p class="set-foot"><span data-saved></span><button type="button" class="set-button" data-reset-all>Reset all</button></p>
    </section>`;
  stage.append(root);

  const q = <T extends Element>(selector: string) => root.querySelector<T>(selector)!;
  const body = q<HTMLElement>('[data-body]');
  const search = q<HTMLInputElement>('[data-search]');
  const settingsEl = q<HTMLElement>('[data-settings]');

  let notes = notebook();
  let current = 1;
  let nextId = 5;
  let query = '';
  /** The note in the editor: its text is drawn only when another one is picked. */
  let shown: number | undefined;
  let made = false;

  let cursor = 0;
  let recordingId: Id | undefined;
  let recordingKeys: string[] = [];
  let problem:
    | { id: Id; text: string; shortcut?: string; conflicts?: KeymapConflict[] }
    | undefined;
  let changed: Id | undefined;
  let tried = false;
  let persisted: Persistence | undefined;
  let stopRecording: AbortController | undefined;

  /* ---------- The app's commands, as data ---------- */

  const keys: Shortcutter = createShortcutter({ target: stage, mac, match: 'key' });

  /** Runs a command, and remembers that a changed shortcut was put to use. */
  const ran =
    (id: Id, effect: () => void): ShortcutHandler =>
    () => {
      effect();
      if (id === changed) tried = true;
      render();
    };
  const inNote = { context: 'editor', preventDefault: true, ignoreInputs: false } as const;

  const keymap: Keymap<Id> = createKeymap(
    keys,
    {
      newNote: {
        keys: 'N',
        description: 'New note',
        run: ran('newNote', () => newNote()),
        preventDefault: true,
      },
      search: {
        keys: 'Slash',
        description: 'Search',
        run: ran('search', () => search.focus()),
        preventDefault: true,
      },
      pin: {
        keys: 'P',
        description: 'Pin',
        run: ran('pin', () => pin()),
        preventDefault: true,
      },
      bold: {
        keys: 'ControlOrMeta+B',
        description: 'Bold',
        run: ran('bold', () => format('bold')),
        ...inNote,
      },
      italic: {
        keys: 'ControlOrMeta+I',
        description: 'Italic',
        run: ran('italic', () => format('italic')),
        ...inNote,
      },
      shortcuts: {
        keys: 'Shift+Slash',
        description: 'Shortcuts',
        run: ran('shortcuts', () => toggleSettings()),
        preventDefault: true,
      },
    },
    // The global commands work next to every other context, so they clash with all of them.
    { context: 'global', overlaps: (a, b) => a === b || a === 'global' || b === 'global' },
  );

  keys.contexts.activate('preview');
  for (const key of ['Enter', 'Space'] as const)
    keys.listen(key, () => options.onOpen(), {
      context: 'preview',
      preventDefault: true,
      description: 'Open Notes',
    });

  // The rest of the screen: the list, the note, search and the settings each have their own keys.
  const list = { context: 'list', preventDefault: true } as const;
  const held = { phases: ['down', 'press'] } as const;

  keys.listen('ArrowDown', () => move(1), {
    ...list,
    phases: [...held.phases],
    description: 'Next note',
  });
  keys.listen('ArrowUp', () => move(-1), {
    ...list,
    phases: [...held.phases],
    description: 'Previous note',
  });
  keys.listen('Enter', () => edit(), { ...list, description: 'Write' });
  keys.listen('Escape', () => options.onQuit(), { ...list, description: 'Quit' });

  // preventDefault: the browser would close the dialog on Escape.
  const typing = { ignoreInputs: false, preventDefault: true } as const;

  keys.listen('Escape', () => leave(), {
    ...typing,
    context: 'editor',
    description: 'Leave the note',
  });
  keys.listen('Enter', () => leave(), {
    ...typing,
    context: 'search',
    description: 'Go to the results',
  });
  keys.listen(
    'Escape',
    () => {
      query = search.value = '';
      leave();
    },
    { ...typing, context: 'search', description: 'Clear and leave search' },
  );

  const settings = { context: 'settings', preventDefault: true } as const;

  keys.listen('ArrowDown', () => choose(1), {
    ...settings,
    phases: [...held.phases],
    description: 'Next command',
  });
  keys.listen('ArrowUp', () => choose(-1), {
    ...settings,
    phases: [...held.phases],
    description: 'Previous command',
  });
  keys.listen('Enter', () => void change(ids()[cursor]!), {
    ...settings,
    description: 'Change its shortcut',
  });
  for (const key of ['Delete', 'Backspace'] as const)
    keys.listen(key, () => toggle(ids()[cursor]!), {
      ...settings,
      description: 'Turn it off or on',
    });
  keys.listen(
    'Escape',
    () => {
      if (!problem) return toggleSettings();
      problem = undefined;
      render();
    },
    { ...settings, description: 'Close the settings' },
  );

  const ids = () => keymap.commands().map((c) => c.id);
  const previewing = () => keys.contexts.isActive('preview');

  /** Outside the fields: the settings while they show, else the list. */
  function home(): void {
    keys.contexts.activate('global', settingsEl.hidden ? 'list' : 'settings');
  }

  function leave(): void {
    (document.activeElement as HTMLElement | null)?.blur();
    home();
    stage.focus({ preventScroll: true });
    render();
  }

  // The fields have their own context while they have the focus, however they got or lost it.
  for (const [field, context] of [
    [body, ['global', 'editor']],
    [search, ['search']],
  ] as const) {
    field.addEventListener('focus', () => {
      if (previewing()) return;
      keys.contexts.activate(...context);
      emit();
    });
    field.addEventListener('blur', () => {
      if (!keys.contexts.isActive(context.at(-1)!)) return;
      home();
      emit(); // not render(): new rows under a pressed mouse button would swallow the click
    });
  }

  /* ---------- Notes ---------- */

  /** Pinned first, then as they come; searching filters. */
  const visible = () =>
    [...notes.filter((n) => n.pinned), ...notes.filter((n) => !n.pinned)].filter((n) =>
      plain(n.html.replaceAll('</div>', ' </div>')).toLowerCase().includes(query.toLowerCase()),
    );

  function newNote(): void {
    const note = { id: nextId++, title: '', more: '', html: '', pinned: false };

    notes.unshift(note);
    query = search.value = '';
    current = note.id;
    made = true;
    render();
    // With the settings open you are trying keys: stay there. Otherwise, write.
    if (settingsEl.hidden && !previewing()) edit();
  }

  function pin(): void {
    const note = notes.find((n) => n.id === current);

    if (note) note.pinned = !note.pinned;
  }

  function move(by: number): void {
    const all = visible();
    const index = all.findIndex((n) => n.id === current) + by;

    current = all[Math.max(0, Math.min(all.length - 1, index))]?.id ?? current;
    render();
  }

  /** Into the note, with the caret at its end. */
  function edit(): void {
    body.focus({ preventScroll: true });
    getSelection()?.selectAllChildren(body);
    getSelection()?.collapseToEnd();
    render();
  }

  let formatting = false;

  /** execCommand is old, but every browser has it and it keeps the caret and the browser's undo. */
  function format(style: 'bold' | 'italic'): void {
    formatting = true;
    document.execCommand(style);
    formatting = false;
  }

  // The browser has its own ⌘B and ⌘I in a rich text field. Here only the keymap decides, or a
  // shortcut that is off would still make bold. Pasted text comes in plain.
  body.addEventListener('beforeinput', (event) => {
    if (event.inputType.startsWith('format') && !formatting) event.preventDefault();
    if (event.inputType === 'insertFromDrop') event.preventDefault();
  });
  body.addEventListener('paste', (event) => {
    event.preventDefault();
    document.execCommand('insertText', false, event.clipboardData?.getData('text/plain') ?? '');
  });
  body.addEventListener('input', () => {
    const note = notes.find((n) => n.id === current);
    const lines = body.innerText.split('\n').filter((line) => line.trim());

    if (!note) return;
    note.html = lines.length ? body.innerHTML : '';
    note.title = lines[0] ?? '';
    note.more = lines[1] ?? '';
    render();
  });
  search.addEventListener('input', () => {
    query = search.value;
    const all = visible();

    if (!all.some((n) => n.id === current) && all[0]) current = all[0].id;
    render();
  });

  /* ---------- The settings: changing a shortcut ---------- */

  function toggleSettings(): void {
    const open = settingsEl.hidden !== false;

    if (!open) stopRecording?.abort();
    settingsEl.hidden = !open;
    root.classList.toggle('has-settings', open);
    problem = undefined;
    options.onSettings(open);
    if (!previewing()) leave();
    else render();
  }

  async function change(id: Id): Promise<void> {
    if (recordingId) return;
    // Out of the note first: recording puts back the contexts it started with.
    leave();
    cursor = ids().indexOf(id);
    problem = undefined;
    recordingId = id;
    recordingKeys = [];
    stopRecording = new AbortController();
    render();

    // While recording, no other shortcut runs: pressing N records N instead of making a note.
    const shortcut = await recordShortcut(keys, {
      signal: stopRecording.signal,
      onKeys: (held) => {
        recordingKeys = held;
        render();
      },
    });

    recordingId = undefined;
    if (shortcut) apply(id, shortcut);
    render();
  }

  function apply(id: Id, shortcut: string): void {
    // Keys the browser or the OS keeps for itself: a shortcut there would never fire.
    const reserved = keymap.reserved(shortcut);

    if (reserved) {
      problem = { id, text: `The browser keeps it: ${reserved.toLowerCase()}.` };
      return;
    }
    try {
      keymap.remap(id, shortcut);
      problem = undefined;
      changed = id;
      tried = false;
    } catch (error) {
      if (!(error instanceof KeymapConflictError)) throw error;
      const other = error.conflicts[0];

      problem = {
        id,
        shortcut,
        conflicts: error.conflicts,
        text: `Already used by ${other?.description ?? other?.command ?? 'another shortcut'}.`,
      };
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
    if (keymap.keys(id).length) keymap.disable(id);
    else keymap.reset(id);
    if (changed === id) changed = undefined;
    problem = undefined;
    render();
  }

  function reset(id?: Id): void {
    keymap.reset(id);
    changed = undefined;
    problem = undefined;
    render();
  }

  function choose(by: number): void {
    cursor = Math.max(0, Math.min(ids().length - 1, cursor + by));
    render();
  }

  /* ---------- Drawing ---------- */

  const el = (tag: string, className: string, ...children: (Node | string)[]) => {
    const element = document.createElement(tag);

    element.className = className;
    element.append(...children);
    return element;
  };

  function button(label: string, run: () => void, className = 'set-button'): HTMLButtonElement {
    const b = el('button', className, label) as HTMLButtonElement;

    b.type = 'button';
    b.addEventListener('mousedown', (e) => e.preventDefault());
    b.addEventListener('click', run);
    return b;
  }

  function noteRow(note: Note): HTMLElement {
    const li = el(
      'li',
      'note-row',
      el('strong', '', note.title || 'New note'),
      el('span', '', note.pinned ? 'Pinned' : note.more || '…'),
    );

    li.toggleAttribute('data-cursor', note.id === current);
    li.toggleAttribute('data-pinned', note.pinned);
    li.addEventListener('mousedown', (event) => {
      event.preventDefault();
      current = note.id;
      leave();
    });
    return li;
  }

  /** A command and its keys, which are a button to change them; Off and Reset on the chosen one. */
  function commandRow(
    entry: ReturnType<typeof keymap.commands>[number],
    index: number,
  ): HTMLElement {
    const id = entry.id;
    const recording = recordingId === id;
    const shortcut = button(
      '',
      () => (recording ? stopRecording?.abort() : void change(id)),
      'set-keys',
    );
    const actions = el('span', 'set-actions');
    const name = el('span', 'set-name', entry.description ?? id);
    const li = el('li', 'set-row', name, shortcut, actions);

    shortcut.title = recording ? 'Cancel' : `Change the shortcut of ${entry.description}`;
    if (recording) shortcut.append(recordingKeys.length ? keycaps(recordingKeys) : 'Press keys…');
    else if (entry.keys.length) shortcut.append(keycaps(entry.keys[0]!));
    else shortcut.append('Off');

    li.toggleAttribute('data-cursor', index === cursor);
    li.toggleAttribute('data-customized', entry.customized);
    li.toggleAttribute('data-recording', recording);
    li.addEventListener('click', (event) => {
      if (event.target !== li && event.target !== name) return;
      cursor = index;
      render();
    });
    if (index === cursor && !recording) {
      actions.append(button(entry.keys.length ? 'Off' : 'On', () => toggle(id)));
      // Turned off, On is the way back already.
      if (entry.customized && entry.keys.length) actions.append(button('Reset', () => reset(id)));
    }

    if (problem?.id === id) {
      const message = el('p', 'set-problem', problem.text);
      // Keys of this screen itself (the arrows, Enter) belong to no command: nothing to replace.
      const { conflicts, shortcut: wanted } = problem;

      if (conflicts?.every((c) => c.command) && wanted)
        message.append(
          button('Replace', () => {
            replace(id, wanted, conflicts);
            render();
          }),
        );
      li.append(message);
    }
    return li;
  }

  function render(): void {
    const entries = keymap.commands();
    const all = visible();
    const note = notes.find((n) => n.id === current);

    q('[data-notes]').replaceChildren(
      ...all.map(noteRow),
      ...(all.length ? [] : [el('li', 'mail-empty', `Nothing matches “${query}”`)]),
    );
    q('[data-notes] [data-cursor]')?.scrollIntoView({ block: 'nearest' });
    if (note && shown !== note.id) {
      shown = note.id;
      body.innerHTML = note.html || '<div><br></div>';
      body.scrollTop = 0;
    }
    body.toggleAttribute('data-empty', !note?.html);
    q('[data-rows]').replaceChildren(...entries.map(commandRow));
    q('[data-saved]').textContent = entries.some((e) => e.customized)
      ? persisted
        ? 'Saved in this browser'
        : 'Preview: nothing is saved'
      : 'The default shortcuts';
    emit();
  }

  function emit(): void {
    const state = snapshot();

    listeners.forEach((listener) => listener(state));
  }

  function snapshot(): NotesState {
    const command = keymap.commands().find((c) => c.id === changed);

    return {
      context: keys.contexts.active().at(-1) ?? '',
      count: notes.length,
      settings: !settingsEl.hidden,
      recording: Boolean(recordingId),
      problem: Boolean(problem),
      made,
      changed: command?.keys.length
        ? {
            description: command.description!,
            keys: command.keys[0]!,
            inNote: command.context === 'editor',
            tried,
          }
        : undefined,
      newNoteKeys: keymap.keys('newNote')[0],
      settingsKeys: keymap.keys('shortcuts')[0],
    };
  }

  q('[data-reset-all]').addEventListener('mousedown', (e) => e.preventDefault());
  q('[data-reset-all]').addEventListener('click', () => reset());
  keymap.subscribe(render);
  keys.watch(render);

  /* ---------- The preview: an autopilot changes a shortcut, saving nothing ---------- */

  type Step = { label: string; keys?: string; run: () => void };
  let autopilot: ReturnType<typeof setTimeout> | undefined;

  function write(title: string, more: string): void {
    const note = notes.find((n) => n.id === current)!;

    Object.assign(note, { title, more, html: `<div>${title}</div><div>${more}</div>` });
    shown = undefined;
    render();
  }

  const STEPS: Step[] = [
    { label: 'New note', keys: 'N', run: () => newNote() },
    { label: 'Writing: N just types', run: () => write('Names for the band', 'North, Nine, Neon') },
    { label: 'Pin', keys: 'P', run: () => (pin(), render()) },
    { label: 'Shortcuts', keys: 'Shift+Slash', run: () => toggleSettings() },
    {
      label: 'Change: New note',
      keys: 'Enter',
      run: () => ((recordingId = 'newNote'), (recordingKeys = []), render()),
    },
    {
      label: 'Recording the new keys',
      keys: 'Shift+N',
      run: () => ((recordingKeys = keys.resolve('Shift+N')), render()),
    },
    {
      label: 'New note: changed',
      run: () => ((recordingId = undefined), apply('newNote', 'Shift+N'), render()),
    },
    { label: 'New note, with the new keys', keys: 'Shift+N', run: () => newNote() },
    { label: 'Back to the notes', keys: 'Escape', run: () => toggleSettings() },
  ];

  /** Both the preview and the real thing start from the same notes and the default shortcuts. */
  function restart(): void {
    clearTimeout(autopilot);
    persisted?.stop();
    persisted = undefined;
    recordingId = undefined;
    keymap.reset();
    notes = notebook();
    current = 1;
    nextId = 5;
    query = search.value = '';
    shown = undefined;
    made = false;
    cursor = 0;
    changed = undefined;
    tried = false;
    problem = undefined;
    settingsEl.hidden = true;
    root.classList.remove('has-settings');
    options.onSettings(false);
  }

  function startPreview(onStep: (label: string, keys?: string) => void): void {
    restart();
    root.inert = true; // only to look at: a click anywhere opens the real one
    keys.contexts.activate('preview');
    render();
    let i = 0;
    const next = () => {
      if (i > 0 && i % STEPS.length === 0) {
        restart();
        render();
      }
      const step = STEPS[i % STEPS.length]!;

      step.run();
      onStep(step.label, step.keys);
      i++;
      autopilot = setTimeout(next, 1400);
    };

    autopilot = setTimeout(next, 900);
  }

  /** The real thing: what you change is saved, and the last visit's changes come back. */
  function startUsing(): void {
    restart();
    root.inert = false;
    persisted = persistKeymap(keymap, fromLocalStorage(STORAGE_KEY));
    home();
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
    toggleSettings,
    onChange(listener: (state: NotesState) => void) {
      listeners.add(listener);
      listener(snapshot());
    },
    startPreview,
    startUsing,
    stopUsing,
  };
}
