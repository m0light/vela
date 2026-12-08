import { offlineCatalog } from '@/lib/api/offline/catalog';
import { strings } from '@/lib/strings';
import type { MediaSummary, MediaType } from '@/lib/types';

export interface HomeTitle extends MediaSummary {
  genres: string[];
}

export interface GenreOption {
  id: number;
  name: string;
}

export interface ContinueSample {
  title: HomeTitle;
  progressPercent: number;
  remainingMinutes: number;
  detail: string;
}

export interface RailSample {
  title: string;
  items: HomeTitle[];
  seeAllTo: string;
}

const GENRE_NAMES: Record<number, string> = {
  12: 'Adventure',
  14: 'Fantasy',
  16: 'Animation',
  18: 'Drama',
  27: 'Horror',
  28: 'Action',
  35: 'Comedy',
  36: 'History',
  53: 'Thriller',
  80: 'Crime',
  99: 'Documentary',
  878: 'Science Fiction',
  9648: 'Mystery',
  10749: 'Romance',
  10751: 'Family',
  10759: 'Action & Adventure',
  10765: 'Sci-Fi & Fantasy',
  37: 'Western',
};

export const SAMPLE_TITLES: HomeTitle[] = offlineCatalog.map((item) => ({
  ...item,
  genres: item.genreIds
    .map((id) => GENRE_NAMES[id])
    .filter((name): name is string => name !== undefined),
}));

export const GENRES: GenreOption[] = Object.entries(GENRE_NAMES)
  .map(([id, name]) => ({ id: Number(id), name }))
  .filter((genre) => SAMPLE_TITLES.some((title) => title.genreIds.includes(genre.id)))
  .sort((a, b) => a.name.localeCompare(b.name));

function pick(id: number, mediaType: MediaType): HomeTitle {
  const found = SAMPLE_TITLES.find((title) => title.id === id && title.mediaType === mediaType);
  if (!found) throw new Error(`Missing prototype sample ${mediaType}:${id}`);
  return found;
}

const movies = SAMPLE_TITLES.filter((title) => title.mediaType === 'movie');
const tv = SAMPLE_TITLES.filter((title) => title.mediaType === 'tv');

export const FEATURED: HomeTitle[] = SAMPLE_TITLES.slice(0, 5);

export const CONTINUE_WATCHING: ContinueSample[] = [
  {
    title: pick(-9001, 'movie'),
    progressPercent: 42,
    remainingMinutes: 68,
    detail: 'The General',
  },
  {
    title: pick(-9007, 'tv'),
    progressPercent: 63,
    remainingMinutes: 24,
    detail: 'Season 1 · Episode 4',
  },
  {
    title: pick(-9002, 'movie'),
    progressPercent: 18,
    remainingMinutes: 91,
    detail: 'Nosferatu',
  },
];

export const MY_LIST: HomeTitle[] = [
  pick(-9003, 'movie'),
  pick(-9005, 'movie'),
  pick(-9008, 'tv'),
  pick(-9004, 'movie'),
];

export const CATALOG_RAILS: RailSample[] = [
  {
    title: strings.home.popularMovies,
    items: movies.slice(0, 12),
    seeAllTo: '/movies',
  },
  {
    title: strings.home.popularTv,
    items: tv.slice(0, 12),
    seeAllTo: '/tv',
  },
  {
    title: strings.home.topRated,
    items: [...SAMPLE_TITLES].reverse().slice(0, 12),
    seeAllTo: '/movies',
  },
];

export function filterByGenre(titles: HomeTitle[], genreId: number | undefined): HomeTitle[] {
  if (genreId === undefined) return titles;
  return titles.filter((title) => title.genreIds.includes(genreId));
}

export function titleKey(title: Pick<HomeTitle, 'mediaType' | 'id'>): string {
  return `${title.mediaType}-${title.id}`;
}
