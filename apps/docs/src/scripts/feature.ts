// A feature page: its live demo and the framework tabs of its code.
import { createShortcutter } from 'shortcutter';
import { mountContextsDemo } from './contexts-demo';
import { DEMOS } from './feature-demos';
import { mac } from './keycaps';
import { addHelpGroup } from './site';

const demo = document.querySelector<HTMLElement>('[data-demo]');
const contexts = document.querySelector<HTMLElement>('[data-ctx-demo]');

if (demo) DEMOS[demo.dataset.demo!]?.(demo);
if (contexts) mountContextsDemo(contexts);

/* ---------- Framework tabs ---------- */

const tablist = document.querySelector<HTMLElement>('.code-tablist')!;
const tabs = [...tablist.querySelectorAll<HTMLButtonElement>('[role="tab"]')];

function show(tab: HTMLButtonElement, focus = false): void {
  tabs.forEach((other) => {
    const current = other === tab;

    other.setAttribute('aria-selected', String(current));
    other.tabIndex = current ? 0 : -1;
    document.getElementById(other.getAttribute('aria-controls')!)!.hidden = !current;
  });
  if (focus) tab.focus();
}

tabs.forEach((tab) => tab.addEventListener('click', () => show(tab)));

// A second instance on the tab list: the arrow keys move between tabs only while it has focus.
const tabKeys = createShortcutter({ target: tablist, mac, preventDefault: true });
const move = (step: number) => () => {
  const index = tabs.findIndex((tab) => tab.getAttribute('aria-selected') === 'true');

  show(tabs[(index + step + tabs.length) % tabs.length]!, true);
};

tabKeys.listen('ArrowRight', move(1), { description: 'Next framework' });
tabKeys.listen('ArrowLeft', move(-1), { description: 'Previous framework' });
tabKeys.listen('Home', () => show(tabs[0]!, true), { description: 'First framework' });
tabKeys.listen('End', () => show(tabs.at(-1)!, true), { description: 'Last framework' });
addHelpGroup('In the framework tabs', () => tabKeys.shortcuts());
