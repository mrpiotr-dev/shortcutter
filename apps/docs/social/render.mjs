// Renders the link preview and the phone icon into public/, with the Chrome installed on this machine
// (CHROME=/path/to/chrome for another one). Run it after changing og.html or icon.html:
//   node social/render.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const here = (path) => fileURLToPath(new URL(path, import.meta.url));

for (const [page, image, width, height] of [
  ['og.html', 'og.png', 1200, 630],
  ['icon.html', 'apple-touch-icon.png', 180, 180],
]) {
  // A profile of its own, so a running Chrome is left alone.
  const profile = mkdtempSync(join(tmpdir(), 'social-'));

  try {
    execFileSync(
      CHROME,
      [
        '--headless',
        '--hide-scrollbars',
        '--allow-file-access-from-files',
        '--force-device-scale-factor=1',
        `--user-data-dir=${profile}`,
        `--window-size=${width},${height}`,
        '--virtual-time-budget=3000',
        `--screenshot=${here(`../public/${image}`)}`,
        new URL(page, import.meta.url).href,
      ],
      { stdio: 'ignore', timeout: 60_000 },
    );
  } finally {
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
  console.log(`public/${image}`);
}
