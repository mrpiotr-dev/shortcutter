// The Inbox example page: Postbox (mail.ts) inside the example shell (example-shell.ts). An
// autopilot triages the inbox on the page; Open moves Postbox into the dialog. Here: the bar and
// the strip.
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

function render(state: MailState): void {
  $('[data-mail-context]').textContent = state.context;
  $('[data-mail-folder]').textContent = state.folder;
  if (previewing) return;
  strip.primary.hidden = true;
  strip.title.textContent = state.pending ? 'Waiting' : state.last;
  if (state.pending)
    say(strip.text, [
      ['G'],
      ' then ',
      ['I'],
      ' inbox, ',
      ['S'],
      ' starred, ',
      ['A'],
      ' archive, ',
      ['T'],
      ' sent',
    ]);
  else if (state.context === 'search')
    say(strip.text, [
      'Type to filter; ',
      ['Enter'],
      ' results, ',
      ['Escape'],
      ' clears. J and K just type',
    ]);
  else if (state.context === 'compose')
    say(strip.text, [['ControlOrMeta+Enter'], ' sends, ', ['Escape'], ' discards']);
  else
    say(strip.text, [
      ['J'],
      ' ',
      ['K'],
      ' move · ',
      ['E'],
      ' archive · ',
      ['Slash'],
      ' search · ',
      ['Shift+Slash'],
      ' all keys',
    ]);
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

    say(
      strip.text,
      second
        ? [[first!], ' then ', [second], ' · Open Postbox and try it']
        : [[first!], ' · Open Postbox and try it'],
    );
  });
}

startPreview();
shell.attach(mail.keys, 'Postbox (in the mail client)');
