import { createComponent } from 'solid-js';
import { generateHydrationScript, renderToString } from 'solid-js/web';
import { App } from './App';

export const render = async () =>
  generateHydrationScript() +
  renderToString(() => createComponent(App, { onopen() {}, onshortcutter() {} }));
