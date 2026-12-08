import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

/**
 * Bundles the Electron main and preload entry points. TypeScript cannot inline
 * the SQL migrations or the build-time TMDB credentials, so esbuild does both:
 * migrations via the text loader, credentials via `define`.
 */

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outdir = join(root, 'dist-electron');

function readEnvFile() {
  const env = {};
  const path = join(root, '.env');
  if (!existsSync(path)) return env;
  for (const raw of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const separator = line.indexOf('=');
    if (separator < 0) continue;
    const key = line.slice(0, separator).trim();
    let value = line.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    env[key] = value;
  }
  return env;
}

const envFile = readEnvFile();
const readToken = process.env.VELA_TMDB_READ_TOKEN ?? envFile.VELA_TMDB_READ_TOKEN ?? '';
const apiKey = process.env.VELA_TMDB_API_KEY ?? envFile.VELA_TMDB_API_KEY ?? '';
const openSubtitlesApiKey =
  process.env.VELA_OPENSUBTITLES_API_KEY ?? envFile.VELA_OPENSUBTITLES_API_KEY ?? '';
const wyzieApiKey = process.env.VELA_WYZIE_API_KEY ?? envFile.VELA_WYZIE_API_KEY ?? '';

// Deliberately not VELA_*: Vite exposes VELA_* to the renderer bundle, and
// these credentials must stay in the Electron main process only.
const imdbApiKey = process.env.IMDB_API_KEY ?? envFile.IMDB_API_KEY ?? '';
const imdbDataSetId = process.env.IMDB_DATASET_ID ?? envFile.IMDB_DATASET_ID ?? '';
const imdbRevisionId = process.env.IMDB_REVISION_ID ?? envFile.IMDB_REVISION_ID ?? '';
const imdbAssetId = process.env.IMDB_ASSET_ID ?? envFile.IMDB_ASSET_ID ?? '';
const imdbAccessKey = process.env.IMDB_AWS_ACCESS_KEY_ID ?? envFile.IMDB_AWS_ACCESS_KEY_ID ?? '';
const imdbSecretKey =
  process.env.IMDB_AWS_SECRET_ACCESS_KEY ?? envFile.IMDB_AWS_SECRET_ACCESS_KEY ?? '';
const imdbSessionToken = process.env.IMDB_AWS_SESSION_TOKEN ?? envFile.IMDB_AWS_SESSION_TOKEN ?? '';

const shared = {
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  outdir,
  outExtension: { '.js': '.cjs' },
  external: ['electron', 'electron-updater'],
  loader: { '.sql': 'text' },
  logLevel: 'info',
  sourcemap: process.env.VELA_ELECTRON_SOURCEMAP === '1',
  define: {
    __VELA_TMDB_READ_TOKEN__: JSON.stringify(readToken.trim()),
    __VELA_TMDB_API_KEY__: JSON.stringify(apiKey.trim()),
    __VELA_OPENSUBTITLES_API_KEY__: JSON.stringify(openSubtitlesApiKey.trim()),
    __VELA_WYZIE_API_KEY__: JSON.stringify(wyzieApiKey.trim()),
    __VELA_IMDB_API_KEY__: JSON.stringify(imdbApiKey.trim()),
    __VELA_IMDB_DATASET_ID__: JSON.stringify(imdbDataSetId.trim()),
    __VELA_IMDB_REVISION_ID__: JSON.stringify(imdbRevisionId.trim()),
    __VELA_IMDB_ASSET_ID__: JSON.stringify(imdbAssetId.trim()),
    __VELA_IMDB_AWS_ACCESS_KEY_ID__: JSON.stringify(imdbAccessKey.trim()),
    __VELA_IMDB_AWS_SECRET_ACCESS_KEY__: JSON.stringify(imdbSecretKey.trim()),
    __VELA_IMDB_AWS_SESSION_TOKEN__: JSON.stringify(imdbSessionToken.trim()),
    'process.env.NODE_ENV': JSON.stringify(process.env.NODE_ENV ?? 'production'),
  },
};

await build({
  ...shared,
  entryPoints: [{ in: join(root, 'electron/main.ts'), out: 'main' }],
  // Electron's own module resolution is available at runtime.
  packages: 'external',
});

await build({
  ...shared,
  entryPoints: [{ in: join(root, 'electron/preload.ts'), out: 'preload' }],
  // The sandboxed preload must not require anything beyond `electron`.
  packages: 'bundle',
});

console.log(`electron bundles written to ${outdir}`);
