declare module '*.sql' {
  const content: string;
  export default content;
}

/** Build-time TMDB credentials, inlined by scripts/build-electron.mjs. */
declare const __VELA_TMDB_READ_TOKEN__: string;
declare const __VELA_TMDB_API_KEY__: string;
declare const __VELA_OPENSUBTITLES_API_KEY__: string;
declare const __VELA_WYZIE_API_KEY__: string;

/** Optional official IMDb API credentials, inlined into the main process only. */
declare const __VELA_IMDB_API_KEY__: string;
declare const __VELA_IMDB_DATASET_ID__: string;
declare const __VELA_IMDB_REVISION_ID__: string;
declare const __VELA_IMDB_ASSET_ID__: string;
declare const __VELA_IMDB_AWS_ACCESS_KEY_ID__: string;
declare const __VELA_IMDB_AWS_SECRET_ACCESS_KEY__: string;
declare const __VELA_IMDB_AWS_SESSION_TOKEN__: string;
