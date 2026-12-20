// What every example page (/examples/*, ExamplePage.astro) does around its example:
// - the example previews on the page; the primary button or a click moves the whole block into a
//   modal dialog, where it has the keyboard to itself: the page cannot scroll and the site's own
//   keys (T, G then D, ?) wait. Esc, Quit or closing the dialog brings it back;
// - the keys column shows what is held right now (subscribe()) and the shortcuts of the active
//   contexts (shortcuts({ active: true })), and the site's ? screen lists them too.
import type { ShortcutInfo, Shortcutter } from 'shortcutter';
import { keycaps } from '../keycaps';
import { addHelpGroup, setBaseContexts } from '../site';

export const $ = <T extends Element>(selector: string) => document.querySelector<T>(selector)!;

/**
 * A line of text with keycaps in it: `['Press ', ['Space'], ' to play']`. A one-item list is a
 * shortcut (`['ControlOrMeta+D']`), a longer one lists key names.
 */
export function say(el: HTMLElement, parts: (string | string[])[]): void {
  el.replaceChildren(
    ...parts.map((part) =>
      typeof part === 'string' ? part : keycaps(part.length === 1 ? part[0]! : part),
    ),
  );
}

export type ExampleShell = {
  stage: HTMLElement;
  dialog: HTMLDialogElement;
  strip: { root: HTMLElement; title: HTMLElement; text: HTMLElement; primary: HTMLButtonElement };
  isOpen: () => boolean;
  open: () => void;
  close: () => void;
  /** Says whether what the cog in the bar opens is open (pages with a `cog`). */
  setCog: (open: boolean) => void;
  /** Hooks the example's instance up to the keys column and the help screen. */
  attach: (keys: Shortcutter, helpTitle: string) => void;
};

export type ShellOptions = {
  /** Right after the dialog opens and the stage has focus: start the example's live part. */
  onOpen: () => void;
  /** After the dialog closed and the block is back on the page: back to the preview. */
  onClose: () => void;
  /** The primary button while the dialog is open (e.g. Play on, Climb again). */
  onPrimary?: () => void;
  /** The cog in the bar; without it, the cog shows and hides the keys column. */
  onCog?: () => void;
};

export function createExampleShell(options: ShellOptions): ExampleShell {
  const stage = $<HTMLElement>('[data-stage]');
  const dialog = $<HTMLDialogElement>('[data-dialog]');
  const slot = $<HTMLElement>('[data-slot]');
  const block = $<HTMLElement>('[data-block]');
  const strip = {
    root: $<HTMLElement>('[data-strip]'),
    title: $<HTMLElement>('[data-strip-title]'),
    text: $<HTMLElement>('[data-strip-text]'),
    primary: $<HTMLButtonElement>('[data-primary]'),
  };

  const cog = document.querySelector<HTMLButtonElement>('[data-cog]');

  function setCog(on: boolean): void {
    cog?.setAttribute('aria-expanded', String(on));
    if (!options.onCog) block.classList.toggle('show-side', on);
  }

  cog?.addEventListener('click', () => {
    if (options.onCog) options.onCog();
    else setCog(cog.getAttribute('aria-expanded') !== 'true');
  });

  function open(): void {
    if (dialog.open) return;
    setCog(false);
    // Keep the page's layout while the block is away.
    slot.style.minHeight = `${slot.offsetHeight}px`;
    dialog.append(block);
    dialog.showModal();
    // While the dialog is open, the site's own keys wait: every key is the example's.
    setBaseContexts(() => []);
    stage.focus({ preventScroll: true });
    options.onOpen();
  }

  function close(): void {
    if (dialog.open) dialog.close();
  }

  // Escape, Quit or the browser closing it: the block goes back to the page and the preview goes on.
  dialog.addEventListener('close', () => {
    slot.append(block);
    slot.style.minHeight = '';
    setBaseContexts(() => ['default']);
    options.onClose();
  });

  $('[data-quit]').addEventListener('click', close);
  strip.primary.addEventListener('click', () => {
    if (!dialog.open) return open();
    stage.focus({ preventScroll: true });
    options.onPrimary?.();
  });
  // The preview on the page: a click anywhere on it opens the example.
  stage.addEventListener('click', () => {
    if (!dialog.open) open();
  });
  // Switches above the keys keep the focus on the example, so pressing one does not blur it.
  for (const button of document.querySelectorAll<HTMLButtonElement>(
    '.ex-action:not([data-quit]), [data-cog]',
  )) {
    button.addEventListener('mousedown', (event) => event.preventDefault());
  }

  function attach(keys: Shortcutter, helpTitle: string): void {
    const held = $<HTMLElement>('[data-held]');

    keys.subscribe((pressed) => {
      if (pressed.length) held.replaceChildren(keycaps(pressed));
      else held.innerHTML = '<span class="muted">Nothing held</span>';
    });

    const render = () => {
      const dl = $<HTMLElement>('[data-controls]');

      $('[data-context]').textContent = keys.contexts.active().join(', ') || 'none';
      dl.replaceChildren(
        ...rows(keys.shortcuts({ active: true })).flatMap(([combos, description]) => {
          const dt = document.createElement('dt');
          const dd = document.createElement('dd');

          combos.forEach((combo, i) => {
            if (i > 0) dt.append(' ');
            dt.append(keycaps(combo));
          });
          dd.textContent = description;
          return [dt, dd];
        }),
      );
    };

    keys.watch(render);
    render();
    addHelpGroup(helpTitle, () => keys.shortcuts({ active: true }));
  }

  return { stage, dialog, strip, isOpen: () => dialog.open, open, close, setCog, attach };
}

/** One row per description: "Play" is Space or Enter. */
function rows(list: ShortcutInfo[]): [string[][], string][] {
  const byDescription = new Map<string, string[][]>();

  for (const info of list) {
    if (!info.description) continue;
    byDescription.set(info.description, [
      ...(byDescription.get(info.description) ?? []),
      info.keys,
    ]);
  }
  return [...byDescription].map(([description, keys]) => [keys, description]);
}
