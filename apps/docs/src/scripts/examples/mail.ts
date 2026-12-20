// Postbox: a mail client on the keyboard, the Inbox example (/examples/inbox/).
//
// What shortcutter does here:
// - sequences for going places: G then I, S, A or T (shortcutter/sequences), with a "G …" sign while
//   the second key is awaited (observe());
// - J and K move and repeat while held; letters act on the message under the cursor;
// - / jumps into search, where the input guard keeps J, K and E typing letters;
// - compose, search and help are contexts, each with only its own keys;
// - ? opens a help screen built from shortcuts() and sequences(): nothing is written twice.

import { createShortcutter, type Shortcutter } from 'shortcutter';
import { formatShortcut } from 'shortcutter/format';
import { createSequences } from 'shortcutter/sequences';
import { keycaps, mac } from '../keycaps';

type Folder = 'inbox' | 'starred' | 'archive' | 'sent';
type Message = {
  id: number;
  from: string;
  subject: string;
  body: string;
  folder: 'inbox' | 'archive' | 'sent';
  starred: boolean;
  read: boolean;
  time: string;
};

/** Fictional people and places, for the example only. */
function mailbox(): Message[] {
  const list: Omit<Message, 'id'>[] = [
    {
      from: 'Mira Kowal',
      subject: 'Poster proofs are in',
      body: 'The red is warmer than on screen. Shall we go with the second proof?',
      folder: 'inbox',
      starred: true,
      read: false,
      time: '09:41',
    },
    {
      from: 'Teo Brandt',
      subject: 'Lunch on Thursday?',
      body: 'The new place by the station does a great soup. Noon works for me.',
      folder: 'inbox',
      starred: false,
      read: false,
      time: '09:12',
    },
    {
      from: 'Studio Kwadrat',
      subject: 'Invoice 2026-114',
      body: 'Attached is the invoice for the November sessions. Thank you!',
      folder: 'inbox',
      starred: false,
      read: true,
      time: '08:55',
    },
    {
      from: 'Night Train Records',
      subject: 'Your vinyl has shipped',
      body: 'Your order is on its way and should arrive within three days.',
      folder: 'inbox',
      starred: false,
      read: false,
      time: 'Yesterday',
    },
    {
      from: 'Lena Ortiz',
      subject: 'Keyboard shortcuts for the editor',
      body: 'Could the editor take ⌘K for the command menu, like everything else?',
      folder: 'inbox',
      starred: true,
      read: true,
      time: 'Yesterday',
    },
    {
      from: 'Paper Lantern Co.',
      subject: 'Workshop: folding a lantern',
      body: 'Bring scissors and patience. Paper is on us.',
      folder: 'inbox',
      starred: false,
      read: true,
      time: 'Mon',
    },
    {
      from: 'Jonas Weber',
      subject: 'Re: the type specimen',
      body: 'Jost at 600 for the headings, and keep the body at 400. Looks sharp.',
      folder: 'inbox',
      starred: false,
      read: false,
      time: 'Mon',
    },
    {
      from: 'Ana Silva',
      subject: 'Photos from the trip',
      body: 'The lighthouse ones came out best. The rest are in the shared folder.',
      folder: 'inbox',
      starred: false,
      read: true,
      time: 'Sun',
    },
    {
      from: 'Ravi Menon',
      subject: 'Standup moved to 10:15',
      body: 'Just for this week, the room is taken at 10.',
      folder: 'inbox',
      starred: false,
      read: true,
      time: 'Sat',
    },
    {
      from: 'Hollow Pines Library',
      subject: 'Your loan is due',
      body: 'A friendly reminder: "Grids and Colour" is due back on Friday.',
      folder: 'archive',
      starred: false,
      read: true,
      time: 'Fri',
    },
    {
      from: 'Mira Kowal',
      subject: 'Re: poster sizes',
      body: 'A2 for the shop windows, A4 for the counter.',
      folder: 'archive',
      starred: true,
      read: true,
      time: 'Thu',
    },
    {
      from: 'You',
      subject: 'Re: Lunch on Thursday?',
      body: 'Noon is perfect, see you there.',
      folder: 'sent',
      starred: false,
      read: true,
      time: 'Thu',
    },
  ];

  return list.map((m, i) => ({ ...m, id: i + 1 }));
}

const FOLDERS: { folder: Folder; name: string; keys: string }[] = [
  { folder: 'inbox', name: 'Inbox', keys: 'G I' },
  { folder: 'starred', name: 'Starred', keys: 'G S' },
  { folder: 'archive', name: 'Archive', keys: 'G A' },
  { folder: 'sent', name: 'Sent', keys: 'G T' },
];

export type MailState = {
  folder: string;
  context: string;
  last: string;
  /** Waiting for the second key of a sequence: "G". */
  pending: string;
};

export type MailOptions = { onOpen: () => void; onQuit: () => void };

export function createMail(stage: HTMLElement, options: MailOptions) {
  const listeners = new Set<(state: MailState) => void>();
  const root = document.createElement('div');

  root.className = 'mail';
  root.innerHTML = `
    <nav class="mail-folders" aria-label="Folders"></nav>
    <section class="mail-list" aria-label="Messages">
      <label class="mail-search"><span aria-hidden="true">/</span><input type="search" placeholder="Search mail" aria-label="Search mail" data-search /></label>
      <ul data-rows></ul>
    </section>
    <article class="mail-read" data-read></article>
    <form class="mail-compose" data-compose hidden>
      <p class="mail-compose-head">New message</p>
      <input data-to placeholder="To" aria-label="To" />
      <input data-subject placeholder="Subject" aria-label="Subject" />
      <textarea data-body placeholder="Write here; ${formatShortcut('ControlOrMeta+Enter', { mac })} sends" aria-label="Message"></textarea>
    </form>
    <div class="mail-help" data-help hidden></div>
    <p class="mail-toast" data-toast hidden></p>
    <p class="mail-pending" data-pending hidden></p>`;
  stage.append(root);

  const q = <T extends Element>(selector: string) => root.querySelector<T>(selector)!;
  const search = q<HTMLInputElement>('[data-search]');
  const compose = q<HTMLFormElement>('[data-compose]');
  const help = q<HTMLElement>('[data-help]');
  const toast = q<HTMLElement>('[data-toast]');
  const pendingEl = q<HTMLElement>('[data-pending]');

  let messages = mailbox();
  let folder: Folder = 'inbox';
  let cursor = 0;
  let open: number | undefined;
  let selected = new Set<number>();
  let query = '';
  let last = 'Ready';
  let pending = '';
  let undoStack: { label: string; snapshot: string }[] = [];
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  let pendingTimer: ReturnType<typeof setTimeout> | undefined;

  /* ---------- Keys: printed letters, a context per mode ---------- */

  const keys: Shortcutter = createShortcutter({ target: stage, mac, match: 'key' });
  const sequences = createSequences(keys);
  const list = { context: 'list' } as const;
  const stay = { ...list, preventDefault: true } as const;

  keys.contexts.activate('preview');
  keys.listen('Enter', () => options.onOpen(), {
    context: 'preview',
    preventDefault: true,
    description: 'Open Postbox',
  });
  keys.listen('Space', () => options.onOpen(), {
    context: 'preview',
    preventDefault: true,
    description: 'Open Postbox',
  });

  // The key that finishes a sequence is not also its own shortcut: G then S goes to Starred, and
  // must not star the message under the cursor too. Sequences run first (they observe keys before
  // shortcuts match), so the shortcut can tell it is the same key press.
  let ended: Event | undefined;
  const act =
    (run: () => void) =>
    (event: Event): void => {
      if (event !== ended) run();
    };

  keys.listen(
    'J',
    act(() => move(1)),
    {
      ...stay,
      phases: ['down', 'press'],
      description: 'Next message',
    },
  );
  keys.listen(
    'K',
    act(() => move(-1)),
    {
      ...stay,
      phases: ['down', 'press'],
      description: 'Previous message',
    },
  );
  keys.listen(
    'O',
    act(() => openCurrent()),
    { ...list, description: 'Open' },
  );
  keys.listen(
    'Enter',
    act(() => openCurrent()),
    { ...stay, description: 'Open' },
  );
  keys.listen(
    'U',
    act(() => closeMessage()),
    { ...list, description: 'Back to the list' },
  );
  keys.listen(
    'X',
    act(() => toggleSelect()),
    { ...list, description: 'Select' },
  );
  keys.listen(
    'E',
    act(() => archive()),
    { ...list, description: 'Archive (or back to the inbox)' },
  );
  keys.listen(
    'S',
    act(() => star()),
    { ...list, description: 'Star' },
  );
  keys.listen(
    'Z',
    act(() => undo()),
    { ...list, description: 'Undo the last action' },
  );
  keys.listen(
    'R',
    act(() => startCompose(true)),
    { ...stay, description: 'Reply' },
  );
  keys.listen(
    'C',
    act(() => startCompose(false)),
    { ...stay, description: 'Compose' },
  );
  keys.listen('Slash', () => startSearch(), { ...stay, description: 'Search' });
  keys.listen('Shift+Slash', () => showHelp(), { ...stay, description: 'Keyboard shortcuts (?)' });
  keys.listen('ControlOrMeta+Slash', () => showHelp(), {
    ...stay,
    description: 'Keyboard shortcuts',
  });
  keys.listen('Escape', () => escape(), { ...stay, description: 'Close, deselect, then quit' });
  for (const { folder: f, name, keys: seq } of FOLDERS) {
    sequences.listen(seq, (event) => ((ended = event), go(f)), {
      context: 'list',
      description: `Go to ${name}`,
    });
  }

  // Search, compose and help: only their own keys, and these work while typing.
  const typing = { ignoreInputs: false, preventDefault: true } as const;

  keys.listen('Enter', () => endSearch(true), {
    ...typing,
    context: 'search',
    description: 'Go to the results',
  });
  keys.listen('Escape', () => endSearch(false), {
    ...typing,
    context: 'search',
    description: 'Clear and leave search',
  });
  keys.listen('ControlOrMeta+Enter', () => send(), {
    ...typing,
    context: 'compose',
    description: 'Send',
  });
  keys.listen('Escape', () => endCompose('Discarded'), {
    ...typing,
    context: 'compose',
    description: 'Discard',
  });
  keys.listen('Escape', () => hideHelp(), { ...typing, context: 'help', description: 'Close' });
  keys.listen('Shift+Slash', () => hideHelp(), {
    ...typing,
    context: 'help',
    description: 'Close',
  });

  // The "G …" sign: a G in the list starts a sequence; the next key (or a second) ends the wait.
  keys.observe((event, { phase, shortcut }) => {
    if (phase !== 'down' || !keys.contexts.isActive('list')) return;
    if ((event.target as Element | null)?.closest?.('input, textarea')) return;
    clearTimeout(pendingTimer);
    pending = shortcut === 'g' ? 'G' : '';
    if (pending) pendingTimer = setTimeout(() => ((pending = ''), render()), 1000);
    render();
  });

  /* ---------- Commands ---------- */

  const visible = () =>
    messages.filter((m) => {
      const inFolder =
        folder === 'starred' ? m.starred && m.folder !== 'sent' : m.folder === folder;
      const text = `${m.from} ${m.subject} ${m.body}`.toLowerCase();

      return inFolder && (!query || text.includes(query.toLowerCase()));
    });
  const current = () => visible()[cursor];

  function remember(label: string): void {
    undoStack.push({ label, snapshot: JSON.stringify(messages) });
  }

  function notify(text: string, undoable = false): void {
    last = text;
    toast.replaceChildren(text, ...(undoable ? [' · ', keycaps('Z'), ' to undo'] : []));
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toast.hidden = true), 2500);
  }

  function move(by: number): void {
    const count = visible().length;

    cursor = Math.max(0, Math.min(count - 1, cursor + by));
    if (open !== undefined) openCurrent();
    last = by > 0 ? 'Next' : 'Previous';
    render();
  }

  function openCurrent(): void {
    const m = current();

    if (!m) return;
    open = m.id;
    m.read = true;
    last = 'Open';
    render();
  }

  function closeMessage(): void {
    open = undefined;
    last = 'Back';
    render();
  }

  function toggleSelect(): void {
    const m = current();

    if (!m) return;
    if (selected.has(m.id)) selected.delete(m.id);
    else selected.add(m.id);
    last = `${selected.size} selected`;
    render();
  }

  /** The selected messages, or the one under the cursor. */
  const targets = () =>
    (selected.size
      ? messages.filter((m) => selected.has(m.id))
      : [current()].filter(Boolean)) as Message[];

  function archive(): void {
    const list = targets().filter((m) => m.folder !== 'sent');

    if (!list.length) return;
    remember('Archive');
    const back = folder === 'archive';

    for (const m of list) m.folder = back ? 'inbox' : 'archive';
    selected = new Set();
    if (open !== undefined && list.some((m) => m.id === open)) open = undefined;
    cursor = Math.min(cursor, Math.max(0, visible().length - 1));
    notify(
      `${list.length === 1 ? 'Conversation' : `${list.length} conversations`} ${back ? 'moved to the inbox' : 'archived'}`,
      true,
    );
    render();
  }

  function star(): void {
    const list = targets();

    if (!list.length) return;
    remember('Star');
    const on = !list.every((m) => m.starred);

    for (const m of list) m.starred = on;
    notify(on ? 'Starred' : 'Unstarred', true);
    render();
  }

  function undo(): void {
    const step = undoStack.pop();

    if (!step) return;
    messages = JSON.parse(step.snapshot) as Message[];
    notify(`Undid: ${step.label.toLowerCase()}`);
    render();
  }

  function go(next: Folder): void {
    folder = next;
    cursor = 0;
    open = undefined;
    selected = new Set();
    pending = '';
    last = `Go to ${FOLDERS.find((f) => f.folder === next)!.name}`;
    render();
  }

  function escape(): void {
    if (open !== undefined) closeMessage();
    else if (selected.size) {
      selected = new Set();
      last = 'Deselect';
      render();
    } else if (query) {
      query = '';
      search.value = '';
      render();
    } else options.onQuit();
  }

  /* ---------- Search: the input guard at work ---------- */

  function startSearch(): void {
    keys.contexts.activate('search');
    search.focus();
    search.select();
    last = 'Search: J and K just type';
    render();
  }

  search.addEventListener('input', () => {
    query = search.value;
    cursor = 0;
    render();
  });

  function endSearch(keep: boolean): void {
    if (!keep) {
      query = '';
      search.value = '';
    }
    keys.contexts.activate('list');
    stage.focus({ preventScroll: true });
    last = keep ? `Results for “${query}”` : 'Search cleared';
    render();
  }

  /* ---------- Compose and help: contexts of their own ---------- */

  function startCompose(reply: boolean): void {
    const m = current();

    compose.hidden = false;
    q<HTMLInputElement>('[data-to]').value = reply && m ? m.from : '';
    q<HTMLInputElement>('[data-subject]').value =
      reply && m ? `Re: ${m.subject.replace(/^Re: /, '')}` : '';
    q<HTMLTextAreaElement>('[data-body]').value = '';
    keys.contexts.activate('compose');
    (reply ? q<HTMLTextAreaElement>('[data-body]') : q<HTMLInputElement>('[data-to]')).focus();
    last = reply ? 'Reply' : 'Compose';
    render();
  }

  function send(): void {
    const to = q<HTMLInputElement>('[data-to]').value || 'someone';

    remember('Send');
    messages.push({
      id: Date.now(),
      from: 'You',
      subject: q<HTMLInputElement>('[data-subject]').value || '(no subject)',
      body: q<HTMLTextAreaElement>('[data-body]').value,
      folder: 'sent',
      starred: false,
      read: true,
      time: 'Now',
    });
    endCompose(`Sent to ${to}`);
  }

  function endCompose(note: string): void {
    compose.hidden = true;
    keys.contexts.activate('list');
    stage.focus({ preventScroll: true });
    notify(note, note.startsWith('Sent'));
    render();
  }

  /** The help screen: every shortcut and sequence of the list, from shortcuts() and sequences(). */
  function showHelp(): void {
    const rows: [HTMLElement, string][] = [
      ...keys
        .shortcuts({ context: 'list' })
        .filter((s) => s.description)
        .map((s): [HTMLElement, string] => [keycaps(s.keys), s.description!]),
      ...sequences.sequences({ context: 'list' }).map((s): [HTMLElement, string] => {
        const caps = document.createElement('span');

        s.steps.forEach((step, i) => {
          if (i > 0) caps.append(' then ');
          caps.append(keycaps(step));
        });
        return [caps, s.description ?? s.sequence];
      }),
    ];
    const dl = document.createElement('dl');

    for (const [caps, text] of rows) {
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');

      dt.append(caps);
      dd.textContent = text;
      dl.append(dt, dd);
    }
    const title = document.createElement('p');

    title.className = 'mail-help-title';
    title.append(
      'Keyboard shortcuts · generated from shortcuts() and sequences() · ',
      keycaps('Escape'),
      ' closes',
    );
    help.replaceChildren(title, dl);
    help.hidden = false;
    toast.hidden = true;
    keys.contexts.activate('help');
    last = 'Help';
    render();
  }

  function hideHelp(): void {
    help.hidden = true;
    keys.contexts.activate('list');
    last = 'Ready';
    render();
  }

  /* ---------- Drawing ---------- */

  function render(): void {
    const items = visible();

    cursor = Math.min(cursor, Math.max(0, items.length - 1));
    q('.mail-folders').replaceChildren(
      ...FOLDERS.map(({ folder: f, name, keys: seq }) => {
        const button = document.createElement('button');
        const unread = messages.filter(
          (m) => (f === 'starred' ? m.starred && m.folder !== 'sent' : m.folder === f) && !m.read,
        ).length;

        button.type = 'button';
        button.className = 'mail-folder';
        button.setAttribute('aria-current', String(f === folder));
        button.append(
          name,
          ...(unread
            ? [Object.assign(document.createElement('b'), { textContent: String(unread) })]
            : []),
        );
        button.title = seq.replace(' ', ' then ');
        button.addEventListener('mousedown', (e) => e.preventDefault());
        button.addEventListener('click', () => {
          go(f);
          stage.focus({ preventScroll: true }); // out of search, if the field had the focus
        });
        return button;
      }),
    );
    q('[data-rows]').replaceChildren(
      ...items.map((m, i) => {
        const li = document.createElement('li');

        li.className = 'mail-row';
        li.toggleAttribute('data-cursor', i === cursor);
        li.toggleAttribute('data-unread', !m.read);
        li.toggleAttribute('data-selected', selected.has(m.id));
        li.toggleAttribute('data-open', m.id === open);
        li.innerHTML = `<span class="mail-star" aria-label="${m.starred ? 'Starred' : ''}">${m.starred ? '★' : '☆'}</span><span class="mail-from"></span><span class="mail-subject"></span><span class="mail-time">${m.time}</span>`;
        li.querySelector('.mail-from')!.textContent = m.from;
        li.querySelector('.mail-subject')!.textContent = m.subject;
        li.addEventListener('click', () => {
          cursor = i;
          openCurrent();
        });
        return li;
      }),
      ...(items.length
        ? []
        : [
            Object.assign(document.createElement('li'), {
              className: 'mail-empty',
              textContent: query ? `Nothing matches “${query}”` : 'Nothing here',
            }),
          ]),
    );
    q('[data-rows] [data-cursor]')?.scrollIntoView({ block: 'nearest' });

    const read = q<HTMLElement>('[data-read]');
    const m = messages.find((x) => x.id === open);

    if (m) {
      read.innerHTML = '<h3></h3><p class="mail-meta"></p><p class="mail-body"></p>';
      read.querySelector('h3')!.textContent = m.subject;
      read.querySelector('.mail-meta')!.textContent = `${m.from} · ${m.time}`;
      read.querySelector('.mail-body')!.textContent = m.body;
    } else {
      read.innerHTML = '';
      read.append(Object.assign(document.createElement('p'), { className: 'mail-hint' }));
      read
        .querySelector('.mail-hint')!
        .append(
          keycaps('J'),
          ' ',
          keycaps('K'),
          ' move · ',
          keycaps('O'),
          ' open · ',
          keycaps('G'),
          ' then ',
          keycaps('S'),
          ' starred · ',
          keycaps('Shift+Slash'),
          ' all keys',
        );
    }
    pendingEl.hidden = !pending;
    pendingEl.replaceChildren(
      ...(pending ? [keycaps('G'), ' then… I inbox, S starred, A archive, T sent'] : []),
    );

    emit();
  }

  function emit(): void {
    const state = snapshot();

    listeners.forEach((listener) => listener(state));
  }

  function snapshot(): MailState {
    return { folder, context: keys.contexts.active().join(', '), last, pending };
  }

  /* ---------- The preview: an autopilot triages the inbox ---------- */

  type Step = { keys: string; label: string; run: () => void };
  let autopilot: ReturnType<typeof setTimeout> | undefined;

  const STEPS: Step[] = [
    { keys: 'J', label: 'Next message', run: () => move(1) },
    { keys: 'J', label: 'Next message', run: () => move(1) },
    { keys: 'O', label: 'Open', run: () => openCurrent() },
    { keys: 'J', label: 'Next, still reading', run: () => move(1) },
    { keys: 'U', label: 'Back to the list', run: () => closeMessage() },
    { keys: 'E', label: 'Archive', run: () => archive() },
    { keys: 'S', label: 'Star', run: () => star() },
    { keys: 'Z', label: 'Undo', run: () => undo() },
    { keys: 'X', label: 'Select', run: () => toggleSelect() },
    { keys: 'J', label: 'Next message', run: () => move(1) },
    { keys: 'X', label: 'Select', run: () => toggleSelect() },
    { keys: 'E', label: 'Archive both', run: () => archive() },
    { keys: 'G S', label: 'Go to Starred', run: () => go('starred') },
    { keys: 'G A', label: 'Go to Archive', run: () => go('archive') },
    { keys: 'G I', label: 'Go to Inbox', run: () => go('inbox') },
  ];

  function startPreview(onStep: (keys: string, label: string) => void): void {
    stopPreview();
    reset();
    keys.contexts.activate('preview');
    render();
    let i = 0;
    const next = () => {
      if (i > 0 && i % STEPS.length === 0) reset();
      const step = STEPS[i % STEPS.length]!;

      step.run();
      onStep(step.keys, step.label);
      i++;
      autopilot = setTimeout(next, 1100);
    };

    autopilot = setTimeout(next, 700);
  }

  function stopPreview(): void {
    clearTimeout(autopilot);
  }

  function reset(): void {
    messages = mailbox();
    folder = 'inbox';
    cursor = 0;
    open = undefined;
    selected = new Set();
    query = '';
    search.value = '';
    undoStack = [];
    compose.hidden = true;
    help.hidden = true;
    toast.hidden = true;
    last = 'Ready';
    render();
  }

  function startUsing(): void {
    stopPreview();
    reset();
    keys.contexts.activate('list');
    render();
  }

  // The fields of search and compose take the keys while they have focus; leaving them by mouse
  // goes back to the list.
  search.addEventListener('focus', () => keys.contexts.isActive('list') && startSearch());
  search.addEventListener('blur', () => {
    if (!keys.contexts.isActive('search')) return;
    keys.contexts.activate('list');
    last = query ? `Results for “${query}”` : 'Ready';
    emit(); // not render(): new rows under a pressed mouse button would swallow the click
  });

  render();

  return {
    keys,
    sequences,
    onChange(listener: (state: MailState) => void) {
      listeners.add(listener);
      listener(snapshot());
    },
    startPreview,
    startUsing,
  };
}
