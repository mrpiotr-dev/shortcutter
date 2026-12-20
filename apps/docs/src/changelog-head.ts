// The changelog pages are all titled "Changelog" with the site's description. Search results and
// shared links get the version and its date instead.
import { defineRouteMiddleware, type StarlightRouteData } from '@astrojs/starlight/route-data';
import releaseDates from './data/release-dates.json';

const VERSION_PAGE = /^\/docs\/changelog\/version\/(\d+)-(\d+)-(\d+)\/?$/;

export const onRequest = defineRouteMiddleware(({ locals, url }) => {
  const { head } = locals.starlightRoute;
  const version = VERSION_PAGE.exec(url.pathname)?.slice(1).join('.');

  if (version) {
    const day = (releaseDates as Record<string, string>)[version];
    const date =
      day && new Date(day).toLocaleDateString('en-GB', { dateStyle: 'long', timeZone: 'UTC' });

    describe(
      head,
      `shortcutter ${version}`,
      `What is new in shortcutter ${version}${date ? `, released on ${date}` : ''}: features, changes and fixes.`,
    );
  } else if (url.pathname === '/docs/changelog/') {
    describe(
      head,
      'shortcutter changelog',
      'Every release of shortcutter and its React, Vue, Svelte and Solid adapters, with its date and what changed.',
    );
  }
});

function describe(head: StarlightRouteData['head'], title: string, description: string): void {
  for (const { attrs } of head) {
    if (!attrs) continue;
    if (attrs.property === 'og:title') attrs.content = title;
    if (attrs.property === 'og:description' || attrs.name === 'description')
      attrs.content = description;
  }
}
