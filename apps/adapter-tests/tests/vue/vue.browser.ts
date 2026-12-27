import { createApp, createSSRApp } from 'vue';
import { testAdapter } from '../contract';
import { App } from './App';

testAdapter('vue', {
  hydrate(container, props) {
    const app = createSSRApp(App, props);
    app.mount(container);
    return () => app.unmount();
  },
  mount(container, props) {
    const app = createApp(App, props);
    app.mount(container);
    return () => app.unmount();
  },
});
