import { createElement, StrictMode } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { testAdapter, type AppProps } from '../contract';
import { App } from './App';

const app = (props: AppProps) => createElement(StrictMode, null, createElement(App, props));

testAdapter('react', {
  hydrate(container, props) {
    const root = hydrateRoot(container, app(props), {
      // React repairs a mismatch and reports it here, not on the console.
      onRecoverableError: (error) => console.error(error),
    });
    return () => root.unmount();
  },
  mount(container, props) {
    const root = createRoot(container);
    root.render(app(props));
    return () => root.unmount();
  },
});
