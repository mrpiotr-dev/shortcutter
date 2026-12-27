import { hydrate, mount, unmount } from 'svelte';
import { testAdapter } from '../contract';
import App from './App.svelte';

testAdapter('svelte', {
  hydrate(target, props) {
    const app = hydrate(App, { target, props });
    return () => unmount(app);
  },
  mount(target, props) {
    const app = mount(App, { target, props });
    return () => unmount(app);
  },
});
