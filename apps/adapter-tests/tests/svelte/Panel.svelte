<script lang="ts">
  import { useShortcut } from '@shortcutter/svelte';

  let { onclose }: { onclose: () => void } = $props();

  useShortcut('Escape', () => onclose(), { description: 'Close the panel', ignoreInputs: false });
</script>

<section><input /></section>
