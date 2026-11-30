// A feature page: its live demo and the framework tabs of its code.
import { createShortcutter } from 'shortcutter';
import { KEY_DEMOS } from '../data/demos';
import { mountContextsDemo } from './contexts-demo';
import { DEMO_CONTEXT, DEMOS } from './feature-demos';
import { mac } from './keycaps';
import { addHelpGroup, setBaseContexts, shortcutter } from './site';

const demo = document.querySelector<HTMLElement>('[data-demo]');
const contexts = document.querySelector<HTMLElement>('[data-ctx-demo]');

if (demo) DEMOS[demo.dataset.demo!]?.(demo);
if (contexts) mountContextsDemo(contexts);

/* ---------- Demos that take keys: off until "Try it here" ---------- */

if (demo?.hasAttribute('data-key-demo')) {
  const id = demo.dataset.demo!;
  const cta = demo.querySelector<HTMLElement>('[data-demo-cta]')!;
  const stopButton = demo.querySelector<HTMLButtonElement>('[data-demo-stop]')!;

  // The demo's keys live in their own context; activating it is what starting the demo means.
  const start = () => {
    setBaseContexts(() => (KEY_DEMOS[id]?.exclusive ? [DEMO_CONTEXT] : [DEMO_CONTEXT, 'default']));
    demo.classList.add('is-on');
    cta.hidden = true;
    stopButton.hidden = false;
    demo.focus({ preventScroll: true });
  };
  const stop = () => {
    if (!demo.classList.contains('is-on')) return;
    setBaseContexts(() => ['default']);
    demo.classList.remove('is-on');
    cta.hidden = false;
    stopButton.hidden = true;
  };

  demo.querySelector('[data-demo-start]')!.addEventListener('click', start);
  stopButton.addEventListener('click', stop);
  if (!KEY_DEMOS[id]?.usesEscape) {
    shortcutter.listen('Escape', stop, { context: DEMO_CONTEXT, description: 'Stop the demo' });
  }
  // Scrolled out of view, the demo gives the keys back: Space scrolls the page again.
  new IntersectionObserver(([entry]) => {
    if (!entry!.isIntersecting) stop();
  }).observe(demo);
}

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
