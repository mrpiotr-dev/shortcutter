import { defineConfig } from 'vite-plus';
import { playwright } from 'vite-plus/test/browser-playwright';
import { keyDown, keyUp } from '../../packages/core/tests/browser/commands';
import { renderOnServer } from './tests/commands';
import { shared } from './tests/shared';

export default defineConfig({
  ...shared(),
  // Vue's bundler flags; mismatch details name the element when hydration goes wrong.
  define: {
    __VUE_OPTIONS_API__: true,
    __VUE_PROD_DEVTOOLS__: false,
    __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: true,
  },
  test: {
    include: ['tests/**/*.browser.ts'],
    // Only one page of a browser has the focus at a time.
    fileParallelism: false,
    // A fixed port next to the core's browser tests (4325), so both can run at once.
    api: { port: 4326, strictPort: true },
    browser: {
      enabled: true,
      headless: true,
      screenshotFailures: false,
      provider: playwright(),
      instances: [{ browser: 'chromium' }, { browser: 'firefox' }, { browser: 'webkit' }],
      commands: { keyDown, keyUp, renderOnServer },
    },
  },
});
