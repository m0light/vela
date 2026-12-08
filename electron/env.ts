/**
 * Build-time credentials, inlined by scripts/build-electron.mjs. They never
 * reach the renderer: the proxies own the base URLs and the keys.
 */
export const builtinReadToken: string = trim(__VELA_TMDB_READ_TOKEN__);
export const builtinApiKey: string = trim(__VELA_TMDB_API_KEY__);
/** OpenSubtitles application key; used only by the main-process proxy. */
export const builtinOpenSubtitlesApiKey: string = trim(__VELA_OPENSUBTITLES_API_KEY__);
/** Optional Wyzie application key; used only by the main-process proxy. */
export const builtinWyzieApiKey: string = trim(__VELA_WYZIE_API_KEY__);

/** Optional official IMDb Graph API via AWS Data Exchange. */
export const builtinImdbCredentials = {
  apiKey: trim(__VELA_IMDB_API_KEY__),
  dataSetId: trim(__VELA_IMDB_DATASET_ID__),
  revisionId: trim(__VELA_IMDB_REVISION_ID__),
  assetId: trim(__VELA_IMDB_ASSET_ID__),
  accessKeyId: trim(__VELA_IMDB_AWS_ACCESS_KEY_ID__),
  secretAccessKey: trim(__VELA_IMDB_AWS_SECRET_ACCESS_KEY__),
  sessionToken: trim(__VELA_IMDB_AWS_SESSION_TOKEN__),
} as const;

function trim(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}
