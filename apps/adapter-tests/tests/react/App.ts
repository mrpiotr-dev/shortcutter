import { createElement as h, useEffect, useState } from 'react';
import { usePressedKeys, useShortcut, useShortcuts, useShortcutter } from '@shortcutter/react';
import type { AppProps } from '../contract';

function Panel({ onclose }: { onclose: () => void }) {
  useShortcut('Escape', onclose, { description: 'Close the panel', ignoreInputs: false });
  return h('section', null, h('input'));
}

export function App({ onopen, onshortcutter }: AppProps) {
  const shortcutter = useShortcutter();
  const [clicks, setClicks] = useState(0);
  const [open, setOpen] = useState(false);
  const pressed = usePressedKeys();
  const shortcuts = useShortcuts();

  useEffect(() => onshortcutter(shortcutter), [shortcutter, onshortcutter]);
  useShortcut(
    'ControlOrMeta+K',
    () => {
      setOpen(true);
      onopen();
    },
    { description: 'Open the panel', preventDefault: true },
  );

  return h(
    'main',
    null,
    h('button', { onClick: () => setClicks((n) => n + 1) }, `Clicked ${clicks}`),
    h('p', null, open ? 'open' : 'closed'),
    h('output', null, pressed.join('+')),
    h(
      'ul',
      null,
      shortcuts.map((s) => h('li', { key: s.shortcut }, s.description)),
    ),
    open && h(Panel, { onclose: () => setOpen(false) }),
  );
}
