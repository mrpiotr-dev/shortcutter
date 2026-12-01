/**
 * The core's size, as two exact figures:
 * - coreSize(): all exports bundled, minified and gzipped, measured by scripts/compare/size.mjs the same way as
 *   every library in the comparison. This is what an app built with a bundler ships, and the number the site quotes.
 * - scriptSize(): the <script> build (dist/index.iife.js, license banner included), measured at build time.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { SHORTCUTTER } from './libraries';

const file = resolve(process.cwd(), '../../packages/core/dist/index.iife.js');

/** `2.82 kB`: the core as a bundler ships it, from the comparison measurements. */
export function coreSize(): string {
  return `${SHORTCUTTER.gzip.toFixed(2)} kB`;
}

/** `3.03 kB`, or `undefined` if the core package has not been built (only allowed in `astro dev`). */
export function scriptSize(): string | undefined {
  if (!existsSync(file)) {
    if (import.meta.env.DEV) return undefined;
    throw new Error(
      'packages/core/dist/index.iife.js missing: build the core package before the docs.',
    );
  }

  const bytes = gzipSync(readFileSync(file), { level: 9 }).length;

  return `${(bytes / 1000).toFixed(2)} kB`;
}
