// Adds today as the release date of the current version to apps/docs/src/data/release-dates.json,
// which the changelog pages show. Part of `pnpm run version-packages`; if the release goes out on a
// later day, run it again with that day: node scripts/release-date.mjs 2026-12-24
import { readFileSync, writeFileSync } from 'node:fs';

const FILE = 'apps/docs/src/data/release-dates.json';
const { version } = JSON.parse(readFileSync('packages/core/package.json', 'utf8'));
const { [version]: known, ...others } = JSON.parse(readFileSync(FILE, 'utf8'));
const date = process.argv[2] ?? known ?? new Date().toLocaleDateString('sv');

if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`Not a date (YYYY-MM-DD): ${date}`);

writeFileSync(FILE, `${JSON.stringify({ [version]: date, ...others }, null, 2)}\n`);
console.log(`${version}: ${date}`);
