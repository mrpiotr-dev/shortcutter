// Renders the link preview and the phone icon into public/, with the Chrome installed on this machine
// (CHROME=/path/to/chrome for another one), and favicon.ico from favicon.svg. Run it after changing
// og.html, icon.html or the favicon:
//   node social/render.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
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

// favicon.ico, for feed readers and other old software that only looks for that file. Plain bitmaps
// instead of PNGs inside, which the oldest of them cannot read.
const require = createRequire(import.meta.url);
const sharp = createRequire(require.resolve('astro/package.json'))('sharp'); // Astro's own copy

const bitmaps = await Promise.all(
  [16, 32, 48].map(async (size) => {
    const rgba = await sharp(here('../public/favicon.svg'), { density: 72 * (size / 8) })
      .resize(size, size)
      .ensureAlpha()
      .raw()
      .toBuffer();

    return { size, data: bitmap(rgba, size) };
  }),
);
const header = Buffer.alloc(6 + 16 * bitmaps.length);
let offset = header.length;

header.writeUInt16LE(1, 2); // an icon
header.writeUInt16LE(bitmaps.length, 4);
bitmaps.forEach(({ size, data }, i) => {
  const at = 6 + 16 * i;

  header.writeUInt8(size, at);
  header.writeUInt8(size, at + 1);
  header.writeUInt16LE(1, at + 4); // planes
  header.writeUInt16LE(32, at + 6); // bits per pixel
  header.writeUInt32LE(data.length, at + 8);
  header.writeUInt32LE(offset, at + 12);
  offset += data.length;
});
writeFileSync(
  here('../public/favicon.ico'),
  Buffer.concat([header, ...bitmaps.map((b) => b.data)]),
);
console.log('public/favicon.ico');

/** A 32-bit bitmap as icons store it: rows from the bottom up, BGRA, then a 1-bit mask. */
function bitmap(rgba, size) {
  const info = Buffer.alloc(40);
  const pixels = Buffer.alloc(size * size * 4);
  const maskRow = Math.ceil(size / 32) * 4;
  const mask = Buffer.alloc(maskRow * size);

  info.writeUInt32LE(40, 0);
  info.writeInt32LE(size, 4);
  info.writeInt32LE(size * 2, 8); // the pixels and the mask
  info.writeUInt16LE(1, 12);
  info.writeUInt16LE(32, 14);
  info.writeUInt32LE(pixels.length + mask.length, 20);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const from = (y * size + x) * 4;
      const row = size - 1 - y;
      const [r, g, b, a] = rgba.subarray(from, from + 4);

      pixels.set([b, g, r, a], (row * size + x) * 4);
      if (a < 128) mask[row * maskRow + (x >> 3)] |= 0x80 >> (x & 7); // see-through
    }
  }
  return Buffer.concat([info, pixels, mask]);
}
