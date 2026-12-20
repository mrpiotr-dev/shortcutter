// The Inbox example page: Postbox (mail.ts) inside the example shell (example-shell.ts). An
// autopilot clears the inbox on the page; Open moves Postbox into the dialog. Here: the bar and the
// strip, which gives one hint at a time until the inbox is empty.
import { $, createExampleShell, say } from './example-shell';
import { createMail, type MailState } from './mail';

let previewing = true;
const shell = createExampleShell({
  onOpen: () => {
    previewing = false;
    mail.startUsing();
  },
  onClose: () => startPreview(),
});
const { stage, strip } = shell;
const mail = createMail(stage, { onOpen: shell.open, onQuit: shell.close });

type Hint = [title: string, text: (string | string[])[]];

/** The one thing to do next: where you are first, then what you have not tried yet. */
function hint({ context, pending, selected, query, folder, tried, left }: MailState): Hint {
  if (pending)
    return [
      'G, then…',
      [['I'], ' inbox · ', ['S'], ' starred · ', ['A'], ' archive · ', ['T'], ' sent'],
    ];
  if (context === 'search')
    return [
      'Search',
      ['Letters just type here. ', ['Enter'], ' goes to the results, ', ['Escape'], ' clears'],
    ];
  if (context === 'compose')
    return ['New message', [['ControlOrMeta+Enter'], ' sends, ', ['Escape'], ' discards']];
  if (context === 'help') return ['Every shortcut', [['Escape'], ' goes back to the mail']];
  if (context === 'done')
    return [
      'All done',
      [['Enter'], ' brings new mail, ', ['Z'], ' undoes, ', ['Escape'], ' quits'],
    ];
  if (selected)
    return [
      `${selected} selected`,
      [['E'], ' archives, ', ['S'], ' stars, ', ['Escape'], ' deselects'],
    ];
  if (query) return ['Search results', [['Escape'], ' shows the whole folder again']];
  if (!tried.has('archive')) return ['Done with this one?', ['Press ', ['E'], ' to archive it']];
  if (!tried.has('move'))
    return ['Not this one yet?', ['Press ', ['J'], ' for the next message, ', ['K'], ' goes back']];
  if (!tried.has('starred'))
    return ['Go somewhere', ['Press ', ['G'], ', then ', ['S'], ': your starred messages']];
  if (folder !== 'inbox')
    return ['Back to work', ['Press ', ['G'], ', then ', ['I'], ': the inbox']];
  return [
    `${left} to go`,
    [['E'], ' archives, ', ['J'], ' skips, ', ['Shift+Slash'], ' shows every shortcut'],
  ];
}

function render(state: MailState): void {
  $('[data-mail-left]').textContent = state.left ? `${state.left} to go` : 'Inbox zero';
  if (previewing) return;
  const [title, text] = hint(state);

  strip.primary.hidden = true;
  strip.title.textContent = title;
  say(strip.text, text);
}

mail.onChange(render);

function startPreview(): void {
  previewing = true;
  strip.primary.hidden = false;
  strip.title.textContent = 'Autopilot';
  strip.text.textContent = 'Watch it clear the inbox, or take over';
  mail.startPreview((keys, label) => {
    strip.title.replaceChildren(label);
    // A sequence shows both steps: G then S.
    const [first, second] = keys.split(' ');

    say(strip.text, second ? [[first!], ' then ', [second]] : [[first!]]);
  });
}

startPreview();
shell.attach(mail.keys, 'Postbox (in the mail client)');
