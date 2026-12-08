import catalog from '@/data/offline-catalog.json';
import publicDomain from '@/data/public-domain.json';
import type { MediaDetail, MediaSummary, MediaType } from '@/lib/types';

const GENRE_IDS: Record<string, number> = {
  Action: 28,
  Adventure: 12,
  Comedy: 35,
  Crime: 80,
  Drama: 18,
  Fantasy: 14,
  History: 36,
  Horror: 27,
  Mystery: 9648,
  'Science Fiction': 878,
  Thriller: 53,
};

/**
 * Bundled demo metadata. It lets the whole UI be explored before the user adds
 * a TMDB key. It is explicitly not live catalog data and has no availability
 * or rights claims attached. Sample ids are negated so they can never collide
 * with a real TMDB id; `isSample` keeps them away from TMDB.
 */
export const offlineCatalog: MediaSummary[] = catalog.items.map((item) => ({
  id: -item.id,
  mediaType: item.mediaType as MediaType,
  title: item.title,
  overview: item.overview,
  posterPath: null,
  backdropPath: null,
  year: item.year,
  voteAverage: 0,
  voteCount: 0,
  genreIds: item.genres.map((genre) => GENRE_IDS[genre] ?? 0).filter((id) => id !== 0),
  popularity: 0,
  adult: false,
  isSample: true,
}));

/** A bundled item with the extra detail fields the title screen expects. */
export function sampleDetail(item: MediaSummary): MediaDetail {
  const raw = catalog.items.find(
    (entry) => -entry.id === item.id && entry.mediaType === item.mediaType,
  );
  const genres = (raw?.genres ?? []).map((name) => ({
    id: GENRE_IDS[name] ?? 0,
    name,
  }));
  return {
    ...item,
    isSample: true,
    tagline: null,
    runtime: null,
    status: '',
    genres: genres.filter((genre) => genre.id !== 0),
    cast: [],
    videos: [],
    recommendations: [],
    similar: [],
    imdbId: null,
    originalTitle: null,
    homepage: null,
    certification: null,
    originalLanguage: null,
  };
}

export function findSample(mediaType: MediaType, id: number): MediaSummary | null {
  return offlineCatalog.find((item) => item.mediaType === mediaType && item.id === id) ?? null;
}

export function offlineByType(type: MediaType): MediaSummary[] {
  return offlineCatalog.filter((item) => item.mediaType === type);
}

export function offlineTrending(): MediaSummary[] {
  return offlineCatalog.slice(0, 8);
}

export function offlinePopularMovies(): MediaSummary[] {
  return offlineByType('movie');
}

export function offlinePopularTv(): MediaSummary[] {
  return offlineByType('tv');
}

export function offlineTopRated(): MediaSummary[] {
  return [...offlineCatalog].reverse().slice(0, 8);
}

export interface PublicDomainItem {
  id: string;
  title: string;
  year: string;
  creator?: string;
  overview: string;
  runtimeSeconds?: number;
  /** Direct video URL on a verified public-domain host (archive.org). */
  videoUrl?: string;
  subtitles?: { label: string; lang: string; url: string }[];
  /** Human-verifiable rights evidence, shown in the UI. */
  rights: string;
  sourceUrl: string;
}

interface PublicDomainFile {
  items?: PublicDomainItem[];
}

/**
 * The shipped allowlist is intentionally empty until a title passes the manual
 * rights review in scripts/curate-archive.mjs. The Samples page must never
 * present demo metadata as a rights-verified catalog.
 */
export const publicDomainCatalog: PublicDomainItem[] =
  (publicDomain as PublicDomainFile).items ?? [];
