import { defineComponent, h, onMounted, ref, type PropType } from 'vue';
import { usePressedKeys, useShortcut, useShortcuts, useShortcutter } from '@shortcutter/vue';
import type { AppProps } from '../contract';

const Panel = defineComponent({
  emits: ['close'],
  setup(_props, { emit }) {
    useShortcut('Escape', () => emit('close'), {
      description: 'Close the panel',
      ignoreInputs: false,
    });
    return () => h('section', h('input'));
  },
});

export const App = defineComponent({
  props: {
    onopen: { type: Function as PropType<AppProps['onopen']>, required: true },
    onshortcutter: { type: Function as PropType<AppProps['onshortcutter']>, required: true },
  },
  setup(props) {
    const shortcutter = useShortcutter();
    const clicks = ref(0);
    const open = ref(false);
    const pressed = usePressedKeys();
    const shortcuts = useShortcuts();

    onMounted(() => props.onshortcutter(shortcutter));
    useShortcut(
      'ControlOrMeta+K',
      () => {
        open.value = true;
        props.onopen();
      },
      { description: 'Open the panel', preventDefault: true },
    );

    return () =>
      h('main', [
        h('button', { onClick: () => (clicks.value += 1) }, `Clicked ${clicks.value}`),
        h('p', open.value ? 'open' : 'closed'),
        h('output', pressed.value.join('+')),
        h(
          'ul',
          shortcuts.value.map((s) => h('li', { key: s.shortcut }, s.description)),
        ),
        open.value ? h(Panel, { onClose: () => (open.value = false) }) : null,
      ]);
  },
});
