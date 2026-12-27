import { fileURLToPath } from 'node:url';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import solid from 'vite-plugin-solid';
import type { UserConfig } from 'vite-plus';

const packages = fileURLToPath(new URL('../../../packages', import.meta.url));

/** What the browser tests and the server render have in common: compilers, and the adapters' sources. */
export const shared = () =>
  ({
    plugins: [svelte({ configFile: false }), solid({ ssr: true })],
    resolve: {
      // The sources, so the tests need no build and never run against an old one.
      alias: [
        { find: /^shortcutter$/, replacement: `${packages}/core/src/index.ts` },
        { find: /^shortcutter\/(\w+)$/, replacement: `${packages}/core/src/$1.ts` },
        { find: /^@shortcutter\/(\w+)$/, replacement: `${packages}/$1/src/index.ts` },
      ],
    },
  }) satisfies UserConfig;
