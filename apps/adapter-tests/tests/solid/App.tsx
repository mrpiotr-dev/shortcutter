import { createSignal, For, onMount, Show } from 'solid-js';
import {
  createPressedKeys,
  createShortcut,
  createShortcuts,
  useShortcutter,
} from '@shortcutter/solid';
import type { AppProps } from '../contract';

function Panel(props: { onclose: () => void }) {
  createShortcut('Escape', () => props.onclose(), {
    description: 'Close the panel',
    ignoreInputs: false,
  });
  return (
    <section>
      <input />
    </section>
  );
}

export function App(props: AppProps) {
  const shortcutter = useShortcutter();
  const [clicks, setClicks] = createSignal(0);
  const [open, setOpen] = createSignal(false);
  const pressed = createPressedKeys();
  const shortcuts = createShortcuts();

  onMount(() => props.onshortcutter(shortcutter));
  createShortcut(
    'ControlOrMeta+K',
    () => {
      setOpen(true);
      props.onopen();
    },
    { description: 'Open the panel', preventDefault: true },
  );

  return (
    <main>
      <button onClick={() => setClicks((n) => n + 1)}>{`Clicked ${clicks()}`}</button>
      <p>{open() ? 'open' : 'closed'}</p>
      <output>{pressed().join('+')}</output>
      <ul>
        <For each={shortcuts()}>{(s) => <li>{s.description}</li>}</For>
      </ul>
      <Show when={open()}>
        <Panel onclose={() => setOpen(false)} />
      </Show>
    </main>
  );
}
