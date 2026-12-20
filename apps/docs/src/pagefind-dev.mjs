// @ts-check
/**
 * Site search (⌘K) in `astro dev`: Pagefind only indexes a build, so the dev server serves
 * /pagefind/* from the last one (dist/pagefind). Run `pnpm run build` again to refresh it.
 * Without a build the dialog says so, and its commands still work.
 */
import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../dist/pagefind/', import.meta.url));

/** @type {Record<string, string>} */
const TYPES = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
};

/** @returns {import('astro').AstroIntegration} */
export function pagefindInDev() {
  return {
    name: 'shortcutter:pagefind-in-dev',
    hooks: {
      'astro:server:setup': ({ server }) => {
        server.middlewares.use('/pagefind/', (req, res, next) => {
          const path = normalize(join(root, decodeURIComponent((req.url ?? '/').split('?')[0])));

          // Only files inside dist/pagefind.
          if (
            !path.startsWith(root.endsWith(sep) ? root : root + sep) ||
            !existsSync(path) ||
            !statSync(path).isFile()
          ) {
            return next();
          }
          res.setHeader('Content-Type', TYPES[extname(path)] ?? 'application/octet-stream');
          res.setHeader('Cache-Control', 'no-store');
          createReadStream(path).pipe(res);
        });
      },
    },
  };
}
