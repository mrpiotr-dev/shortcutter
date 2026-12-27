import { defineConfig } from 'vite-plus';
import { playwright } from 'vite-plus/test/browser-playwright';
import { insertComposition, keyDown, keyUp, layoutKey } from './tests/browser/commands';

/** `pnpm run test:browser`: the tests that need a real keyboard, focus and typing, in three engines. */
export default defineConfig({
  test: {
    include: ['tests/browser/**/*.browser.ts'],
    // Only one page of a browser has the focus at a time.
    fileParallelism: false,
    // A fixed port, so test runs of other projects on this machine never meet this one.
    api: { port: 4325, strictPort: true },
    browser: {
      enabled: true,
      headless: true,
      screenshotFailures: false,
      provider: playwright(),
      instances: [{ browser: 'chromium' }, { browser: 'firefox' }, { browser: 'webkit' }],
      commands: { insertComposition, keyDown, keyUp, layoutKey },
    },
  },
});
