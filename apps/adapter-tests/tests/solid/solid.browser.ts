import { createComponent, sharedConfig } from 'solid-js';
import { hydrate, render } from 'solid-js/web';
import { testAdapter } from '../contract';
import { App } from './App';

testAdapter('solid', {
  hydrate(container, props) {
    // The other half of a new visit (see serve() in contract.ts): Solid's own copy of the flag.
    Object.assign(sharedConfig, { done: false });
    return hydrate(() => createComponent(App, props), container);
  },
  mount: (container, props) => render(() => createComponent(App, props), container),
});
