import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { App } from './App';

export const render = async () =>
  renderToString(createElement(App, { onopen() {}, onshortcutter() {} }));
