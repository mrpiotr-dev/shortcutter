// The Settings example page: Notes' keyboard settings (settings.ts) inside the example shell
// (example-shell.ts). An autopilot changes shortcuts on the page, saving nothing; Open moves the
// settings into the dialog, where every change is saved. Here: the bar and the strip.
import { $, createExampleShell, say } from './example-shell';
import { createSettings, type SettingsState } from './settings';

let previewing = true;
const shell = createExampleShell({
  onOpen: () => {
    previewing = false;
    settings.startUsing();
  },
  onClose: () => {
    settings.stopUsing();
    startPreview();
  },
});
const { stage, strip } = shell;
const settings = createSettings(stage, { onOpen: shell.open, onQuit: shell.close });

function render(state: SettingsState): void {
  $('[data-set-context]').textContent = state.context;
  if (previewing) return;
  strip.primary.hidden = true;
  strip.title.textContent = state.last;
  if (state.recording)
    say(strip.text, [
      'Press the new shortcut; ',
      ['Escape'],
      ' cancels. Other shortcuts wait meanwhile',
    ]);
  else if (state.context.includes('editor'))
    say(strip.text, [
      'In the note, N and P type; ',
      ['ControlOrMeta+B'],
      ' still makes bold. ',
      ['Escape'],
      ' leaves',
    ]);
  else
    say(strip.text, [
      ['ArrowUp'],
      ' ',
      ['ArrowDown'],
      ' choose · ',
      ['Enter'],
      ' change · ',
      ['Delete'],
      ' off/on · reload: your keys stay',
    ]);
}

settings.onChange(render);

function startPreview(): void {
  previewing = true;
  strip.primary.hidden = false;
  strip.title.textContent = 'Autopilot';
  strip.text.textContent = 'Watch it change shortcuts, or change your own';
  settings.startPreview((label, keys) => {
    strip.title.replaceChildren(label);
    say(
      strip.text,
      keys ? [[keys], ' · Open the settings and try it'] : ['Open the settings and try it'],
    );
  });
}

startPreview();
shell.attach(settings.keys, 'Notes (in the settings)');
