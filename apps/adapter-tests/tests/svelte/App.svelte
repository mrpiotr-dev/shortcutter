<script lang="ts">
  import { onMount } from 'svelte';
  import { getShortcutter, usePressedKeys, useShortcut, useShortcuts } from '@shortcutter/svelte';
  import type { AppProps } from '../contract';
  import Panel from './Panel.svelte';

  let { onopen, onshortcutter }: AppProps = $props();
  let clicks = $state(0);
  let open = $state(false);

  const shortcutter = getShortcutter();
  const pressed = usePressedKeys();
  const shortcuts = useShortcuts();

  onMount(() => onshortcutter(shortcutter));
  useShortcut(
    'ControlOrMeta+K',
    () => {
      open = true;
      onopen();
    },
    { description: 'Open the panel', preventDefault: true },
  );
</script>

<main>
  <button onclick={() => (clicks += 1)}>Clicked {clicks}</button>
  <p>{open ? 'open' : 'closed'}</p>
  <output>{pressed.current.join('+')}</output>
  <ul>
    {#each shortcuts.current as s (s.shortcut)}<li>{s.description}</li>{/each}
  </ul>
  {#if open}<Panel onclose={() => (open = false)} />{/if}
</main>
