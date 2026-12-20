import { docsLoader } from '@astrojs/starlight/loaders';
import { docsSchema } from '@astrojs/starlight/schema';
import type { Loader } from 'astro/loaders';
import { defineCollection } from 'astro:content';
import { changelogsLoader } from 'starlight-changelogs/loader';
import releaseDates from './data/release-dates.json';

// One changelog for all packages: they are released together with the same version.
const changelogs = changelogsLoader([
  {
    provider: 'changeset',
    base: 'docs/changelog',
    changelog: '../../packages/core/CHANGELOG.md',
    title: 'Changelog',
  },
]);

/** Changesets writes no dates into CHANGELOG.md, so each version gets its own from release-dates.json. */
function withDate<T extends Record<string, unknown>>(data: T): T {
  const day = (releaseDates as Record<string, string>)[String(data.title)];

  if (!day)
    throw new Error(
      `No release date for ${String(data.title)}: run \`node scripts/release-date.mjs\`.`,
    );
  // Noon UTC: the same day in (almost) every time zone the site is built in.
  return { ...data, date: new Date(`${day}T12:00:00Z`) };
}

const datedChangelogs: Loader = {
  ...changelogs,
  load: (context) =>
    changelogs.load({
      ...context,
      parseData: (entry) => context.parseData({ ...entry, data: withDate(entry.data) }),
      // With the date, so a changed one is not taken from the cache.
      generateDigest: (entry) =>
        context.generateDigest(
          typeof entry === 'string'
            ? entry
            : { ...entry, data: withDate(entry.data as Record<string, unknown>) },
        ),
    }),
};

export const collections = {
  docs: defineCollection({ loader: docsLoader(), schema: docsSchema() }),
  changelogs: defineCollection({ loader: datedChangelogs }),
};
