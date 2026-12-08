import {
  ANIME_GENRES,
  isAnimeFormat,
  isAnimeSeason,
  isAnimeSort,
  isAnimeStatus,
} from '@/lib/api/anilist/options';
import { currentAnimeSeason } from '@/lib/api/anilist/season';
import type {
  AnimeFilters,
  AnimeFormat,
  AnimeSeason,
  AnimeSort,
  AnimeStatus,
} from '@/lib/api/anilist/types';

export interface AnimeState {
  sort: AnimeSort;
  format?: AnimeFormat | undefined;
  status?: AnimeStatus | undefined;
  season?: AnimeSeason | undefined;
  year?: number | undefined;
  genre?: string | undefined;
  q?: string | undefined;
}

export const DEFAULT_ANIME_STATE: AnimeState = { sort: 'POPULARITY_DESC' };

export function emptyAnimeState(): AnimeState {
  return { ...DEFAULT_ANIME_STATE };
}

function parseYear(value: string | null): number | undefined {
  if (!value) return undefined;
  const year = Number(value);
  const max = new Date().getFullYear() + 1;
  return Number.isInteger(year) && year >= 1950 && year <= max ? year : undefined;
}

export function readAnimeState(params: URLSearchParams): AnimeState {
  const sort = params.get('sort');
  const state: AnimeState = { sort: isAnimeSort(sort) ? sort : 'POPULARITY_DESC' };

  const format = params.get('format');
  if (isAnimeFormat(format)) state.format = format;
  const status = params.get('status');
  if (isAnimeStatus(status)) state.status = status;
  const season = params.get('season');
  if (isAnimeSeason(season)) state.season = season;
  const year = parseYear(params.get('year'));
  if (year !== undefined) state.year = year;
  const genre = params.get('genre');
  if (genre && ANIME_GENRES.includes(genre)) state.genre = genre;
  const q = params.get('q')?.trim();
  if (q) state.q = q;

  return state;
}

export function writeAnimeState(state: AnimeState): URLSearchParams {
  const params = new URLSearchParams();
  if (state.sort !== 'POPULARITY_DESC') params.set('sort', state.sort);
  if (state.format) params.set('format', state.format);
  if (state.status) params.set('status', state.status);
  if (state.season) params.set('season', state.season);
  if (state.year !== undefined) params.set('year', String(state.year));
  if (state.genre) params.set('genre', state.genre);
  if (state.q?.trim()) params.set('q', state.q.trim());
  return params;
}

export function toAnimeFilters(state: AnimeState): AnimeFilters {
  return {
    sort: state.sort,
    ...(state.format ? { format: state.format } : {}),
    ...(state.status ? { status: state.status } : {}),
    ...(state.season ? { season: state.season } : {}),
    ...(state.year === undefined ? {} : { year: state.year }),
    ...(state.genre ? { genre: state.genre } : {}),
    ...(state.q?.trim() ? { search: state.q.trim() } : {}),
  };
}

export function hasAnimeFilters(state: AnimeState): boolean {
  return (
    state.sort !== 'POPULARITY_DESC' ||
    state.format !== undefined ||
    state.status !== undefined ||
    state.season !== undefined ||
    state.year !== undefined ||
    state.genre !== undefined ||
    Boolean(state.q?.trim())
  );
}

export function thisSeasonState(now: Date = new Date()): AnimeState {
  const { season, year } = currentAnimeSeason(now);
  return { sort: 'TRENDING_DESC', season, year };
}

export function animeYearOptions(now: Date = new Date(), back = 30): number[] {
  const top = now.getFullYear() + 1;
  return Array.from({ length: back + 1 }, (_, index) => top - index);
}
