import { readFile, writeFile } from 'node:fs/promises';

/**
 * Builds the compact AniList → TMDB map the renderer ships with.
 * Source: https://github.com/Fribb/anime-lists (ID facts only).
 *
 * Usage: pnpm anime:map [-- --source <local-json-or-url>]
 */
const SOURCE = 'https://raw.githubusercontent.com/Fribb/anime-lists/master/anime-list-mini.json';
const OUTPUT = new URL('../src/data/anime-tmdb-map.json', import.meta.url);
const sourceFlag = process.argv.indexOf('--source');
const source = sourceFlag >= 0 ? process.argv[sourceFlag + 1] : SOURCE;
if (!source) throw new Error('Missing path after --source');

const data = source.startsWith('http')
  ? await (await fetch(source)).json()
  : JSON.parse(await readFile(source, 'utf8'));

const map = {};
for (const entry of data) {
  if (typeof entry.anilist_id !== 'number' || !entry.themoviedb_id) continue;
  const movie = Array.isArray(entry.themoviedb_id.movie)
    ? entry.themoviedb_id.movie[0]
    : entry.themoviedb_id.movie;
  const tv = Array.isArray(entry.themoviedb_id.tv)
    ? entry.themoviedb_id.tv[0]
    : entry.themoviedb_id.tv;
  const tmdbId = typeof movie === 'number' ? movie : typeof tv === 'number' ? tv : null;
  if (typeof tmdbId !== 'number' || !Number.isInteger(tmdbId) || tmdbId <= 0) continue;
  map[entry.anilist_id] = [typeof movie === 'number' ? 'movie' : 'tv', tmdbId];
}

const sorted = Object.fromEntries(
  Object.entries(map)
    .map(([id, value]) => [Number(id), value])
    .sort(([left], [right]) => left - right),
);
const json = JSON.stringify(sorted);
await writeFile(OUTPUT, `${json}\n`);
console.log(`source: ${source}`);
console.log(`entries: ${data.length}`);
console.log(`mapped: ${Object.keys(sorted).length}`);
console.log(`bytes: ${json.length}`);
