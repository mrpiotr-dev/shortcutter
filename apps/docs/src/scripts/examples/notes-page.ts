// The Settings example page: Notes (notes.ts) inside the example shell (example-shell.ts). An
// autopilot changes a shortcut on the page, saving nothing; Open moves Notes into the dialog, where
// every change is saved. Here: the bar and the strip, which gives one hint at a time.
import { $, createExampleShell, say } from './example-shell';
import { createNotes, type NotesState } from './notes';

let previewing = true;
const shell = createExampleShell({
  onOpen: () => {
    previewing = false;
    notes.startUsing();
  },
  onClose: () => {
    notes.stopUsing();
    startPreview();
  },
  onCog: () => notes.toggleSettings(),
});
const { stage, strip } = shell;
const notes = createNotes(stage, {
  onOpen: shell.open,
  onQuit: shell.close,
  onSettings: shell.setCog,
});

type Hint = [title: string, text: (string | string[])[]];

/** The one thing to do next: where you are first, then what you have not tried yet. */
function hint(state: NotesState): Hint {
  const { changed, newNoteKeys, settingsKeys } = state;

  if (state.recording)
    return ['Press the new keys', [['Escape'], ' cancels. Other shortcuts wait meanwhile']];
  if (state.problem)
    return ['Not changed', [['Enter'], ' tries other keys, ', ['Escape'], ' keeps the old ones']];
  if (state.context === 'search')
    return [
      'Search',
      ['Letters just type here. ', ['Enter'], ' goes to the results, ', ['Escape'], ' clears'],
    ];
  if (state.context === 'editor')
    return changed?.inNote && !changed.tried
      ? ['Try it', ['Select a word and press ', [changed.keys]]]
      : ['Write something', ['Letters just type here. ', ['Escape'], ' leaves the note']];
  if (changed && !changed.tried)
    return changed.inNote
      ? ['Try it', ['Click into the note, select a word and press ', [changed.keys]]]
      : ['Try it', ['Press ', [changed.keys], `: ${changed.description.toLowerCase()}`]];
  if (changed) return ['It works', ['Reload the page: your shortcut is still there']];
  if (state.settings)
    return [
      'Pick a command',
      [
        ['ArrowUp'],
        ' ',
        ['ArrowDown'],
        ' choose, ',
        ['Enter'],
        ' changes its keys, ',
        ['Delete'],
        ' turns it off',
      ],
    ];
  if (!state.made && newNoteKeys)
    return ['Start here', ['Press ', [newNoteKeys], ' for a new note']];
  return [
    'Make it yours',
    settingsKeys
      ? ['Press ', [settingsKeys], ' and change any shortcut']
      : ['Open the cog and change any shortcut'],
  ];
}

function render(state: NotesState): void {
  $('[data-notes-count]').textContent = `${state.count} notes`;
  if (previewing) return;
  const [title, text] = hint(state);

  strip.primary.hidden = true;
  strip.title.textContent = title;
  say(strip.text, text);
}

notes.onChange(render);

function startPreview(): void {
  previewing = true;
  strip.primary.hidden = false;
  strip.title.textContent = 'Autopilot';
  strip.text.textContent = 'Watch it change a shortcut, or change your own';
  notes.startPreview((label, keys) => {
    strip.title.replaceChildren(label);
    say(strip.text, keys ? [[keys]] : []);
  });
}

startPreview();
shell.attach(notes.keys, 'Notes');
