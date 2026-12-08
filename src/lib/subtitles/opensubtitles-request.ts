import type { SubtitleSearchRequest } from './types';

export const OPEN_SUBTITLES_BASE = 'https://api.opensubtitles.com/api/v1';
export const OPEN_SUBTITLES_DOWNLOAD_HOSTS = ['opensubtitles.com', 'opensubtitles.org'] as const;
/** @deprecated Use OPEN_SUBTITLES_DOWNLOAD_HOSTS; kept for older imports. */
export const OPEN_SUBTITLES_DOWNLOAD_HOST = OPEN_SUBTITLES_DOWNLOAD_HOSTS[0];

function positiveInteger(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null;
}

function imdbDigits(value: string | null | undefined): string | null {
  if (!value) return null;
  const digits = value.trim().replace(/^tt/i, '');
  return /^\d{5,10}$/.test(digits) ? digits : null;
}

function releaseYear(value: string | null | undefined): string | null {
  if (!value) return null;
  const match = /(?:19|20)\d{2}/.exec(value);
  return match?.[0] ?? null;
}

function firstTitle(titles: readonly string[]): string | null {
  for (const title of titles) {
    const trimmed = title.trim();
    if (trimmed) return trimmed.slice(0, 200);
  }
  return null;
}

/**
 * Builds one language-specific search. The caller runs Arabic first and English
 * second so the returned order always follows Vela's preference.
 */
export function buildOpenSubtitlesSearchUrl(request: SubtitleSearchRequest, language: string): URL {
  const url = new URL(`${OPEN_SUBTITLES_BASE}/subtitles`);
  url.searchParams.set('languages', language);
  url.searchParams.set('order_by', 'download_count');
  url.searchParams.set('order_direction', 'desc');
  url.searchParams.set('page', '1');

  const tmdbId = positiveInteger(request.tmdbId);
  const imdbId = imdbDigits(request.imdbId);
  const season = positiveInteger(request.season);
  const episode = positiveInteger(request.episode);

  if (request.mediaType === 'tv') {
    if (tmdbId !== null) url.searchParams.set('parent_tmdb_id', String(tmdbId));
    if (imdbId !== null) url.searchParams.set('parent_imdb_id', imdbId);
    if (season !== null) url.searchParams.set('season_number', String(season));
    if (episode !== null) url.searchParams.set('episode_number', String(episode));
    url.searchParams.set('type', 'episode');

    // Without a usable parent id, the title is the only search key available.
    if (tmdbId === null && imdbId === null) {
      const title = firstTitle(request.titles);
      if (title) url.searchParams.set('query', title);
    }
    return url;
  }

  if (tmdbId !== null) url.searchParams.set('tmdb_id', String(tmdbId));
  if (imdbId !== null) url.searchParams.set('imdb_id', imdbId);
  url.searchParams.set('type', 'movie');

  if (tmdbId === null && imdbId === null) {
    const title = firstTitle(request.titles);
    if (title) url.searchParams.set('query', title);
    const year = releaseYear(request.year);
    if (year) url.searchParams.set('year', year);
  }
  return url;
}

/**
 * Builds a fallback search for subtitles that OpenSubtitles attached to the
 * show feature itself rather than to an episode feature. Older anime OVAs are
 * the common case: their entries have no season/episode metadata and only the
 * release name says which episode the file is for (`goldenboy Ova (1)`).
 *
 * The episode search cannot see those files, so the caller searches by the
 * direct TMDB/IMDb id without `type` or season filters, then keeps the files
 * whose names match the requested episode.
 */
export function buildOpenSubtitlesFeatureSearchUrl(
  request: SubtitleSearchRequest,
  language: string,
): URL | null {
  const tmdbId = positiveInteger(request.tmdbId);
  const imdbId = imdbDigits(request.imdbId);
  if (tmdbId === null && imdbId === null) return null;

  const url = new URL(`${OPEN_SUBTITLES_BASE}/subtitles`);
  url.searchParams.set('languages', language);
  url.searchParams.set('order_by', 'download_count');
  url.searchParams.set('order_direction', 'desc');
  url.searchParams.set('page', '1');
  if (imdbId !== null) url.searchParams.set('imdb_id', imdbId);
  else if (tmdbId !== null) url.searchParams.set('tmdb_id', String(tmdbId));
  return url;
}

interface EpisodeReference {
  season: number;
  episode: number;
}

const SEASON_EPISODE_PATTERNS: readonly RegExp[] = [
  /(?:^|[^a-z0-9])s(?:eason)?[\s._-]*(\d{1,2})[\s._-]*(?:e|ep|episode)[\s._-]*(\d{1,3})(?![0-9])/g,
  /(?:^|[^a-z0-9])(\d{1,2})x(\d{1,3})(?![0-9])/g,
  /(?:^|[^a-z0-9])s(\d{2})(\d{2})(?![0-9])/g,
];

const EPISODE_NUMBER_PATTERNS: readonly RegExp[] = [
  /(?:\(|\[)\s*0*(\d{1,3})\s*(?:\)|\])/g,
  /(?:^|[^a-z0-9])(?:e|ep|episode)[\s._-]*0*(\d{1,3})(?![0-9])/g,
  /(?:^|[^a-z0-9])(?:ova|part|pt|vol(?:ume)?)[\s._-]*0*(\d{1,3})(?![0-9])/g,
  /(?:^|[\s._-])0*(\d{2,3})(?=[\s._-]*(?:$|(?:\(|\[)?\s*\d{3,4}p\b|\.(?:srt|ass|ssa|vtt|sub)\b))/g,
];

function collectEpisodeReferences(text: string): EpisodeReference[] {
  const references: EpisodeReference[] = [];
  for (const pattern of SEASON_EPISODE_PATTERNS) {
    for (const match of text.matchAll(pattern)) {
      const season = Number(match[1]);
      const episode = Number(match[2]);
      if (
        Number.isInteger(season) &&
        Number.isInteger(episode) &&
        season > 0 &&
        episode > 0 &&
        episode <= 999
      ) {
        references.push({ season, episode });
      }
    }
  }
  return references;
}

function collectEpisodeNumbers(raw: string, flattened: string): number[] {
  const numbers: number[] = [];
  for (const pattern of EPISODE_NUMBER_PATTERNS) {
    // The trailing pattern relies on release tags after the number, so it runs
    // on the raw text; the marker patterns work better without punctuation.
    const text = pattern === EPISODE_NUMBER_PATTERNS[3] ? raw : flattened;
    for (const match of text.matchAll(pattern)) {
      const episode = Number(match[1]);
      if (Number.isInteger(episode) && episode > 0 && episode <= 999) numbers.push(episode);
    }
  }
  return numbers;
}

/**
 * True when a release or file name identifies the requested episode. Explicit
 * season/episode tags win: a file tagged `S02E01` never matches season 1 even
 * though it also contains the number 1.
 */
export function subtitleFileMatchesEpisode(
  text: string | null | undefined,
  season: number | null,
  episode: number | null,
): boolean {
  if (episode === null) return true;
  if (!text) return false;

  const raw = text.toLowerCase();
  const flattened = raw.replace(/[()[\]{}]/g, ' ');
  const references = collectEpisodeReferences(flattened);
  if (references.length > 0) {
    return references.some(
      (reference) =>
        reference.episode === episode && (season === null || reference.season === season),
    );
  }

  return collectEpisodeNumbers(raw, flattened).includes(episode);
}

/** Download links must stay on OpenSubtitles before the main process fetches them. */
export function isOpenSubtitlesDownloadUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:') return false;
    const host = url.hostname.toLowerCase();
    return OPEN_SUBTITLES_DOWNLOAD_HOSTS.some(
      (allowed) => host === allowed || host.endsWith(`.${allowed}`),
    );
  } catch {
    return false;
  }
}
