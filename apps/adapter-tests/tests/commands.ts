import { fileURLToPath } from 'node:url';
import { createServer, type ViteDevServer } from 'vite-plus';
import type { BrowserCommand } from 'vite-plus/test/node';
import { shared } from './shared';

export type Framework = 'react' | 'vue' | 'svelte' | 'solid';

let server: Promise<ViteDevServer> | undefined;

/** Vite as a server-rendering app uses it. Not Vitest's own server, which loads modules for tests. */
const start = () =>
  createServer({
    ...shared(),
    configFile: false,
    root: fileURLToPath(new URL('..', import.meta.url)),
    appType: 'custom',
    logLevel: 'error',
    optimizeDeps: { noDiscovery: true },
    // Modules only: no port, no reloads.
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });

/** Runs in Node: the HTML of a framework's app, rendered by its server build as a real server would. */
export const renderOnServer: BrowserCommand<[framework: Framework]> = async (
  _context,
  framework,
) => {
  server ??= start();

  const app = await (await server).ssrLoadModule(`/tests/${framework}/server.ts`);

  return (app as { render: () => Promise<string> }).render();
};

declare module 'vite-plus/test/browser' {
  interface BrowserCommands {
    renderOnServer: (framework: Framework) => Promise<string>;
  }
}
