import { createSSRApp } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { App } from './App';

export const render = () => renderToString(createSSRApp(App, { onopen() {}, onshortcutter() {} }));
