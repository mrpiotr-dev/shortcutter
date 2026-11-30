// The live demos of the feature pages, one function per `data-demo`. They run on the site's
// shortcutter (site.ts), next to the palette and help, so ? lists them too. Demos that take keys
// register them in the `demo` context, which is active only after "Try it here" (feature.ts): until
// then Space scrolls, the arrows and digits do what they always do.
import { createShortcutter } from 'shortcutter';
import { formatKeys, formatShortcut } from 'shortcutter/format';
import { createKeymap, KeymapConflictError } from 'shortcutter/keymap';
import { recordShortcut } from 'shortcutter/record';
import { keycap, keycaps, mac, setKeyText, shortcutText } from './keycaps';
import { sequences, setBaseContexts, shortcutter, track } from './site';

type Demo = (root: HTMLElement) => void;

/** The context of the demos' keys, and whether it is on. */
export const DEMO_CONTEXT = 'demo';
const on = () => shortcutter.contexts.isActive(DEMO_CONTEXT);

const q = <T extends Element>(root: ParentNode, selector: string) =>
  root.querySelector<T>(selector)!;

/** Adds a line to the demo's log, newest first, five lines kept. */
function logger(root: HTMLElement) {
  const log = root.querySelector<HTMLOListElement>('[data-demo-log]');

  return (keys: string, what: string, tone: 'ok' | 'muted' | 'bad' = 'ok') => {
    if (!log) return;
    const item = document.createElement('li');

    log.querySelector('.log-empty')?.remove();
    item.className = `is-${tone}`;
    item.innerHTML = '<span class="log-keys"></span><span></span>';
    setKeyText(item.children[0]!, keys);
    item.children[1]!.textContent = what;
    log.prepend(item);
    while (log.children.length > 5) log.lastElementChild!.remove();
  };
}

function flash(el: Element | null): void {
  if (!el) return;
  el.classList.remove('lit');
  void (el as HTMLElement).offsetWidth; // restart the animation
  el.classList.add('lit');
}

const phases: Demo = (root) => {
  const log = logger(root);
  const pan = q<HTMLElement>(root, '[data-pan]');
  const label = q<HTMLElement>(root, '[data-pan-label]');
  const repeat = q<HTMLElement>(root, '[data-repeat]');
  let repeats = 0;

  shortcutter.listen(
    'Space',
    track((_event, { phase }) => {
      flash(root.querySelector(`[data-phase="${phase}"]`));
      if (phase === 'down') repeats = 0;
      if (phase === 'press') repeat.textContent = `×${(repeats += 1)}`;
      pan.classList.toggle('is-on', phase !== 'up');
      label.textContent = phase === 'up' ? 'Hold Space to pan' : 'Panning';
      if (phase !== 'press')
        log('Space', phase === 'down' ? 'down: panning starts' : `up after ${repeats} repeats`);
    }),
    {
      context: DEMO_CONTEXT,
      phases: ['down', 'press', 'up'],
      preventDefault: true,
      description: 'Hold to pan (demo)',
    },
  );
  shortcutter.listen(
    'ArrowDown',
    track((_event, { phase }) => {
      flash(root.querySelector(`[data-phase="${phase}"]`));
      log(
        shortcutText('ArrowDown'),
        phase === 'down' ? 'down: next item' : 'press: next item again',
      );
    }),
    {
      context: DEMO_CONTEXT,
      phases: ['down', 'press'],
      preventDefault: true,
      description: 'Next item, repeats (demo)',
    },
  );
};

const sequenceDemo: Demo = (root) => {
  const log = logger(root);
  const wait = q<HTMLElement>(root, '[data-sequence-wait]');
  const idle = 'Waiting for a first step';
  // The same timeout as the sequences instance (site.ts uses the default, a second).
  const TIMEOUT = 1000;
  let started = false;
  let timer = 0;

  const reset = (text = idle) => {
    started = false;
    clearTimeout(timer);
    setKeyText(wait, text);
  };

  for (const row of root.querySelectorAll<HTMLElement>('[data-sequence]')) {
    const steps = row.dataset.sequence!;
    const label = row.lastElementChild!.textContent!;

    sequences.listen(
      steps,
      () => {
        flash(row);
        reset();
        log(steps.replace(' ', ' then '), label);
      },
      { context: DEMO_CONTEXT, description: `${label} (demo)` },
    );
  }

  // Sequences have no progress events, so the demo follows the same rules: observe() sees each
  // step before the sequence runs. C starts one; any other key, or a second without one, drops it.
  // A modifier pressed alone is not a step, as in shortcutter/sequences.
  shortcutter.observe((_event, { phase, shortcut }) => {
    if (!on() || phase !== 'down') return;
    const keys = shortcut.split('+');

    if (keys.every((key) => ['control', 'meta', 'alt', 'shift'].includes(key))) return;
    if (shortcut === 'c') {
      reset('C pressed: now I, S or D within a second');
      started = true;
      timer = window.setTimeout(() => {
        reset(`Too slow: more than a second after C. ${idle}`);
        log('C', 'dropped: no next step within a second', 'muted');
      }, TIMEOUT);
    } else if (started && !['i', 's', 'd'].includes(shortcut)) {
      const label = shortcutText(keys);

      reset(`C then ${label}: no sequence goes on like that. ${idle}`);
      log(`C then ${label}`, 'dropped: not a next step', 'muted');
    }
  });
};

const wildcards: Demo = (root) => {
  const log = logger(root);

  shortcutter.listen(
    'Digit*',
    track((_event, { shortcut, pattern }) => {
      const tab = root.querySelector(`[data-tab="${shortcut}"]`);

      flash(tab);
      if (tab) log(shortcut, `tab ${shortcut} (pattern ${pattern})`);
      else log(shortcut, `${pattern} matches every digit: there is no tab ${shortcut}`, 'muted');
    }),
    { context: DEMO_CONTEXT, description: 'Open a tab by its number (demo)' },
  );
  // An exact shortcut wins over a wildcard for the same keys in its context, so 9 runs only this.
  shortcutter.listen(
    'Digit9',
    track((_event, { pattern }) => {
      flash(root.querySelector('[data-tab="9"]'));
      log(pattern, 'last tab: the exact shortcut wins over digit*');
    }),
    { context: DEMO_CONTEXT, description: 'Open the last tab (demo)' },
  );
  shortcutter.listen(
    'Shift+Arrow*',
    track((_event, { shortcut, pattern }) => {
      flash(
        root.querySelector(
          `[data-arrow="${shortcut.split('+').find((k) => k.startsWith('arrow'))}"]`,
        ),
      );
      log(shortcutText(shortcut.split('+')), `pattern ${pattern}`);
    }),
    { context: DEMO_CONTEXT, preventDefault: true, description: 'Extend the selection (demo)' },
  );
};

const help: Demo = (root) => {
  const list = q<HTMLElement>(root, '[data-help-live]');
  const toggles = [...root.querySelectorAll<HTMLInputElement>('[data-context-toggle]')];
  const noop = () => {};

  shortcutter.listen('ControlOrMeta+B', noop, {
    context: 'editor',
    preventDefault: true,
    description: 'Bold',
  });
  shortcutter.listen('ControlOrMeta+I', noop, {
    context: 'editor',
    preventDefault: true,
    description: 'Italic',
  });
  shortcutter.listen('ControlOrMeta+E', noop, {
    context: 'editor',
    preventDefault: true,
    description: 'Code',
  });

  // What a help dialog built on shortcuts() shows: one group per context, the editor's first.
  // Inactive groups stay listed, dimmed, so the dialog keeps its height and shows what `active` says.
  function render(): void {
    list.replaceChildren(
      ...['editor', 'default'].flatMap((context) => {
        const infos = shortcutter.shortcuts({ context }).filter((info) => info.description);
        const active = infos[0]?.active ?? false;
        const heading = document.createElement('h3');

        heading.append(
          context,
          Object.assign(document.createElement('span'), {
            textContent: active ? 'works now' : 'inactive',
          }),
        );
        return [
          heading,
          ...infos.flatMap((info) => {
            const dt = document.createElement('dt');
            const dd = document.createElement('dd');

            dt.append(keycaps(info.keys));
            dd.textContent = info.description!;
            return [dt, dd];
          }),
        ].map((el) => {
          el.classList.toggle('is-inactive', !active);
          return el;
        });
      }),
    );
  }

  // watch() calls back after shortcuts or active contexts change: the list stays current.
  shortcutter.watch(render);
  // Through the site's base contexts, so closing the palette or the help dialog keeps the choice.
  // With default off, the site's own shortcuts (⌘K, T, ⌘/) stop too, and the list says so.
  const apply = () => {
    const on = toggles.filter((toggle) => toggle.checked).map((t) => t.dataset.contextToggle!);

    setBaseContexts(() => on);
  };

  toggles.forEach((toggle) => toggle.addEventListener('change', apply));
  render();
};

function recordInto(root: HTMLElement, done: (shortcut: string | null) => void): void {
  const button = q<HTMLButtonElement>(root, '[data-record]');
  const live = q<HTMLElement>(root, '[data-record-live]');

  button.addEventListener('click', async () => {
    button.textContent = 'Press keys…';
    button.disabled = true;
    const shortcut = await recordShortcut(shortcutter, {
      onKeys: (keys) => live.replaceChildren(...(keys.length ? [keycaps(keys)] : [])),
    });

    button.textContent = 'Record again';
    button.disabled = false;
    button.blur();
    if (!shortcut) live.replaceChildren(); // the Escape that cancelled is not a result
    done(shortcut);
  });
}

const labels: Demo = (root) => {
  recordInto(root, (shortcut) => {
    if (!shortcut) return;
    setKeyText(q<HTMLElement>(root, '[data-out="mac"]'), formatShortcut(shortcut, { mac: true }));
    q<HTMLElement>(root, '[data-out="other"]').textContent = formatShortcut(shortcut, {
      mac: false,
    });
    q<HTMLElement>(root, '[data-out="caps"]').replaceChildren(
      ...formatKeys(shortcut, { mac }).map((label) => keycap(label)),
    );
  });
};

const recorder: Demo = (root) => {
  const status = q<HTMLElement>(root, '[data-out="status"]');

  setKeyText(status, `waiting: try T or ${shortcutText('ControlOrMeta+K')}`);
  recordInto(root, (shortcut) => {
    q<HTMLElement>(root, '[data-out="string"]').textContent = shortcut ? `'${shortcut}'` : 'null';
    setKeyText(
      q<HTMLElement>(root, '[data-out="label"]'),
      shortcut ? formatShortcut(shortcut, { mac }) : '–',
    );
    if (!shortcut) {
      status.textContent = 'cancelled with Escape';
      return;
    }
    // One of the site's own keys (its default context): recording paused it, so it did not run.
    // Not shortcuts({ active: true }): the recorder's context stays active until every key is up.
    const keys = [...shortcutter.resolve(shortcut)].sort().join();
    const paused = shortcutter
      .shortcuts({ context: 'default' })
      .find((info) => [...info.keys].sort().join() === keys && info.description);

    status.textContent = paused ? `paused: “${paused.description}” did not run` : 'recorded';
  });
};

const keymapDemo: Demo = (root) => {
  const log = logger(root);
  const list = q<HTMLElement>(root, '[data-commands]');
  const message = q<HTMLElement>(root, '[data-keymap-msg]');
  const overrides = q<HTMLElement>(root, '[data-overrides]');
  const run = (name: string) =>
    track((_event, { shortcut }) => log(shortcutText(shortcut.split('+')), `${name} ran`));
  const keymap = createKeymap(
    shortcutter,
    {
      bold: {
        keys: 'ControlOrMeta+B',
        description: 'Bold (demo)',
        run: run('Bold'),
        preventDefault: true,
      },
      duplicate: { keys: 'Shift+D', description: 'Duplicate (demo)', run: run('Duplicate') },
      zoom: { keys: 'Z', description: 'Zoom (demo)', run: run('Zoom') },
    },
    {
      context: DEMO_CONTEXT,
      // While the demo is on, its context and the site's default context are active together,
      // so the site's T and ⌘K count as conflicts.
      overlaps: (a, b) => a === b || [a, b].every((c) => c === DEMO_CONTEXT || c === 'default'),
    },
  );

  // Keys a command had before it was turned off, so turning it back on restores them.
  const before = new Map<string, string[]>();
  // The recording in progress, if any: one row records at a time.
  let recording: { id: string; controller: AbortController } | undefined;

  function render(): void {
    list.replaceChildren(
      ...keymap.commands().map(({ id, keys, defaults, description, customized }) => {
        const row = document.createElement('li');
        const on = document.createElement('input');
        const change = document.createElement('button');
        const reset = document.createElement('button');
        const name = description!.replace(' (demo)', '');

        on.type = 'checkbox';
        on.checked = keys.length > 0;
        on.setAttribute('aria-label', `${name} on`);
        change.type = reset.type = 'button';
        change.textContent = 'Change';
        reset.textContent = 'Reset';
        reset.disabled = !customized;
        const cell = document.createElement('span');
        const waiting = () =>
          Object.assign(document.createElement('span'), {
            className: 'keymap-waiting',
            textContent: 'Press keys…',
          });

        cell.append(
          keys.length
            ? keycaps(keys[0]!)
            : Object.assign(document.createElement('span'), {
                className: 'muted',
                textContent: 'off',
              }),
        );
        row.classList.toggle('is-off', !keys.length);
        row.append(
          on,
          cell,
          Object.assign(document.createElement('span'), { textContent: name }),
          change,
          reset,
        );
        // WCAG 2.1.4: a single-key shortcut must be possible to turn off, not only to remap.
        on.addEventListener('change', () => {
          if (!on.checked) {
            before.set(id, keys);
            keymap.disable(id);
            setKeyText(message, `${name} is off: ${shortcutText(keys[0]!)} does nothing now.`);
          } else {
            const back = before.get(id) ?? defaults;

            try {
              if (back.join() === defaults.join()) keymap.reset(id);
              else keymap.remap(id, back);
            } catch (error) {
              if (!(error instanceof KeymapConflictError)) throw error;
              keymap.reset(id);
            }
            setKeyText(message, `${name} is on again: ${shortcutText(keymap.keys(id)[0] ?? '')}.`);
          }
          render();
        });
        // While recording, the button cancels and the keys cell shows what is held: nothing in the
        // row changes width.
        change.addEventListener('click', async () => {
          const again = recording?.id === id;

          recording?.controller.abort();
          if (again) return;
          const controller = new AbortController();

          const shown = [...cell.childNodes];

          recording = { id, controller };
          change.textContent = 'Cancel';
          row.classList.add('is-recording');
          cell.replaceChildren(waiting());
          const shortcut = await recordShortcut(shortcutter, {
            signal: controller.signal,
            onKeys: (held) => cell.replaceChildren(held.length ? keycaps(held) : waiting()),
          });

          // Another row's Change took over: put this row back and leave that recording running.
          if (recording?.controller !== controller) {
            change.textContent = 'Change';
            row.classList.remove('is-recording');
            cell.replaceChildren(...shown);
            return;
          }
          recording = undefined;
          change.blur();
          if (!shortcut) {
            message.textContent = 'Cancelled: the key stays.';
          } else if (keymap.reserved(shortcut)) {
            setKeyText(
              message,
              `${shortcutText(shortcut)} is kept by the browser: ${keymap.reserved(shortcut)!.toLowerCase()}.`,
            );
          } else {
            try {
              keymap.remap(id, shortcut);
              setKeyText(message, `${name} is now ${shortcutText(shortcut)}.`);
            } catch (error) {
              if (!(error instanceof KeymapConflictError)) throw error;
              const [taken] = error.conflicts;

              setKeyText(
                message,
                `${shortcutText(shortcut)} is taken by “${(taken?.description ?? taken?.shortcut)?.replace(' (demo)', '')}” ${taken?.context === DEMO_CONTEXT ? 'in this demo' : `in the ${taken?.context} context`}.`,
              );
              log(shortcutText(shortcut), 'conflict: not changed', 'bad');
            }
          }
          render();
        });
        reset.addEventListener('click', () => {
          keymap.reset(id);
          message.textContent = 'Back to the default.';
          render();
        });
        return row;
      }),
    );
    overrides.textContent = `keymap.overrides() → ${JSON.stringify(keymap.overrides())}`;
  }

  q<HTMLButtonElement>(root, '[data-keymap-reset]').addEventListener('click', () => {
    keymap.reset();
    message.textContent = 'All back to the defaults.';
    render();
  });
  render();
};

const pressed: Demo = (root) => {
  const live = q<HTMLElement>(root, '[data-pressed-live]');
  const player = q<HTMLElement>(root, '[data-player]');
  let x = 50;
  let y = 50;

  shortcutter.subscribe((held) => {
    live.replaceChildren(
      ...(held.length
        ? [keycaps(held)]
        : [
            Object.assign(document.createElement('span'), {
              className: 'muted',
              textContent: 'Nothing held',
            }),
          ]),
    );
  });

  // The game loop reads held keys, so W and D together move diagonally.
  function frame(): void {
    requestAnimationFrame(frame);
    if (!on()) return; // WASD move the square only while the demo is on
    const speed = shortcutter.isPressed('Shift') ? 1.2 : 0.5;

    x = Math.min(
      95,
      Math.max(
        5,
        x + (Number(shortcutter.isPressed('D')) - Number(shortcutter.isPressed('A'))) * speed,
      ),
    );
    y = Math.min(
      90,
      Math.max(
        10,
        y + (Number(shortcutter.isPressed('S')) - Number(shortcutter.isPressed('W'))) * speed,
      ),
    );
    player.style.left = `${x}%`;
    player.style.top = `${y}%`;
  }

  requestAnimationFrame(frame);
};

const MODIFIER_NAMES = ['control', 'meta', 'alt', 'shift'];

const layouts: Demo = (root) => {
  const rows = q<HTMLElement>(root, '[data-layout-rows]');

  /** The name an instance matching by `match` gives this key: a throwaway instance, fed the event. */
  function nameOf(match: 'code' | 'key', event: KeyboardEvent): string {
    const target = new EventTarget();
    const probe = createShortcutter({ target, match, mac });
    let name = '';
    const off = probe.subscribe((held) => {
      name ||= held.filter((key) => !MODIFIER_NAMES.includes(key)).join('+');
    });

    target.dispatchEvent(new KeyboardEvent('keydown', event));
    off();
    probe.destroy();
    return name;
  }

  // Characters only, while the demo is on: ⌘C and the like are not letters typed.
  window.addEventListener('keydown', (event) => {
    if (!root.classList.contains('is-on')) return;
    if (event.repeat || event.key.length !== 1 || event.ctrlKey || event.metaKey) return;
    const physical = nameOf('code', event);
    const printed = nameOf('key', event);
    const row = document.createElement('tr');

    for (const text of [event.code, event.key, physical, printed]) {
      const cell = document.createElement('td');

      cell.textContent = text;
      row.append(cell);
    }
    // On QWERTZ, Z and Y swap: the physical name and the printed letter differ.
    row.classList.toggle('is-different', physical !== printed);
    rows.querySelector('.muted')?.closest('tr')?.remove();
    rows.prepend(row);
    while (rows.children.length > 4) rows.lastElementChild!.remove();
  });
};

const input: Demo = (root) => {
  const log = logger(root);
  const field = q<HTMLInputElement>(root, '[data-field]');

  shortcutter.listen(
    'K',
    track(() => log('K', 'ran: next item')),
    { context: DEMO_CONTEXT, description: 'Next item (demo)' },
  );
  shortcutter.listen(
    'Escape',
    track(() => {
      field.value = '';
      field.blur();
      log('Esc', 'ran: field cleared, also while typing');
    }),
    { context: DEMO_CONTEXT, ignoreInputs: false, description: 'Clear the field (demo)' },
  );
  // observe() sees every key; a K typed into the field shows up here but runs nothing.
  shortcutter.observe((event, { phase, shortcut }) => {
    if (on() && phase === 'down' && shortcut === 'k' && event.target === field)
      log('K', 'typed: skipped while typing', 'muted');
  });
};

const stuck: Demo = (root) => {
  const log = logger(root);
  const pan = q<HTMLElement>(root, '[data-pan]');
  const label = q<HTMLElement>(root, '[data-pan-label]');
  const live = q<HTMLElement>(root, '[data-pressed-live]');

  shortcutter.listen(
    'Space',
    track((event, { phase }) => {
      if (phase === 'press') return; // listened to only so preventDefault covers key repeat
      pan.classList.toggle('is-on', phase === 'down');
      label.textContent = phase === 'down' ? 'Held: now switch windows' : 'Hold Space';
      // An up from blur, visibilitychange or pagehide is the feature at work: the keyup happened
      // in another window, and shortcutter released the key itself.
      log(
        'Space',
        phase === 'down'
          ? 'down'
          : event.type === 'keyup'
            ? 'up, from the keyup'
            : `up, from ${event.type}: released for you`,
      );
    }),
    {
      context: DEMO_CONTEXT,
      // preventDefault() applies when a handler runs: without 'press', the repeats of a held
      // Space would reach the browser and scroll the page.
      phases: ['down', 'press', 'up'],
      preventDefault: true,
      description: 'Hold (demo)',
    },
  );
  shortcutter.subscribe((held) => {
    live.replaceChildren(
      ...(held.length
        ? [keycaps(held)]
        : [
            Object.assign(document.createElement('span'), {
              className: 'muted',
              textContent: 'Nothing held',
            }),
          ]),
    );
  });
};

export const DEMOS: Record<string, Demo> = {
  phases,
  sequences: sequenceDemo,
  wildcards,
  help,
  labels,
  recorder,
  rebind: keymapDemo,
  conflicts: keymapDemo,
  pressed,
  layouts,
  input,
  stuck,
};
