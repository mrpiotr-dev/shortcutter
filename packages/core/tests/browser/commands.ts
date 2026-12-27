/**
 * Run in Node, called from the tests in the browser. Playwright presses the keys, so the browser itself
 * creates the events (`isTrusted`), types into fields and repeats held keys, unlike `dispatchEvent`.
 */
import type { BrowserCommand } from 'vite-plus/test/node';

/** Presses a physical key (`event.code`, e.g. `KeyK`). Again while it is held: a key repeat. */
export const keyDown: BrowserCommand<[code: string]> = ({ page }, code) => page.keyboard.down(code);

/** Releases a physical key. */
export const keyUp: BrowserCommand<[code: string]> = ({ page }, code) => page.keyboard.up(code);

/** Chromium only: presses and releases a key that prints `key`, as another keyboard layout would. */
export const layoutKey: BrowserCommand<[code: string, key: string, modifiers?: number]> = async (
  { context, page },
  code,
  key,
  modifiers = 0,
) => {
  const cdp = await context.newCDPSession(page);

  await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', code, key, modifiers });
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', code, key, modifiers });
  await cdp.detach();
};

/** Chromium only: an input method's unfinished text (e.g. Japanese) in the focused field. */
export const insertComposition: BrowserCommand<[text: string]> = async (
  { context, page },
  text,
) => {
  const cdp = await context.newCDPSession(page);

  await cdp.send('Input.imeSetComposition', {
    text,
    selectionStart: text.length,
    selectionEnd: text.length,
  });
  await cdp.detach();
};

declare module 'vite-plus/test/browser' {
  interface BrowserCommands {
    keyDown: (code: string) => Promise<void>;
    keyUp: (code: string) => Promise<void>;
    layoutKey: (code: string, key: string, modifiers?: number) => Promise<void>;
    insertComposition: (text: string) => Promise<void>;
  }
}
