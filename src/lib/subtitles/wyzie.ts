import type { SubtitleSearchRequest } from './types';

export const WYZIE_BASE = 'https://sub.wyzie.io';
export const WYZIE_DOWNLOAD_HOST = 'wyzie.io';

function imdbId(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim().toLowerCase();
  return /^tt\d{5,10}$/.test(trimmed) ? trimmed : null;
}

function positiveInteger(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null;
}

/** Wyzie accepts a TMDB id or an IMDb id; prefer the exact IMDb id. */
export function wyzieTitleId(request: SubtitleSearchRequest): string | null {
  const imdb = imdbId(request.imdbId);
  if (imdb) return imdb;
  const tmdb = positiveInteger(request.tmdbId);
  return tmdb ? String(tmdb) : null;
}

export function buildWyzieSearchUrl(
  request: SubtitleSearchRequest,
  language: string,
  key: string,
): URL | null {
  const id = wyzieTitleId(request);
  if (!id) return null;

  const url = new URL(`${WYZIE_BASE}/search`);
  url.searchParams.set('id', id);
  url.searchParams.set('language', language);
  url.searchParams.set('format', 'srt,vtt');
  url.searchParams.set('machine', 'exclude');
  url.searchParams.set('sort', 'downloads');
  url.searchParams.set('limit', '20');
  url.searchParams.set('key', key);

  if (request.mediaType === 'tv') {
    const season = positiveInteger(request.season);
    const episode = positiveInteger(request.episode);
    if (season !== null) url.searchParams.set('season', String(season));
    if (episode !== null) url.searchParams.set('episode', String(episode));
  }
  return url;
}

/** A Wyzie download link must stay on Wyzie before the main process fetches it. */
export function isWyzieDownloadUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:') return false;
    const host = url.hostname.toLowerCase();
    return host === WYZIE_DOWNLOAD_HOST || host.endsWith(`.${WYZIE_DOWNLOAD_HOST}`);
  } catch {
    return false;
  }
}

/** Ask Wyzie to return clean SRT so both providers use one parser. */
export function wyzieDownloadUrl(value: string): URL | null {
  if (!isWyzieDownloadUrl(value)) return null;
  const url = new URL(value);
  url.searchParams.set('to', 'srt');
  url.searchParams.set('plain', '1');
  return url;
}
