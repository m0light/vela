import type { AniListMedia } from '@/lib/api/anilist/types';

export const frierenRaw: AniListMedia = {
  id: 154587,
  idMal: 52991,
  title: {
    romaji: 'Sousou no Frieren',
    english: 'Frieren: Beyond Journey’s End',
    native: '葬送のフリーレン',
  },
  description: 'The elf mage Frieren<br>walks a new road &amp; remembers the past.',
  coverImage: {
    extraLarge: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx154587.jpg',
    large: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx154587.jpg',
    color: '#bbf1a1',
  },
  bannerImage: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/154587.jpg',
  season: 'FALL',
  seasonYear: 2023,
  format: 'TV',
  status: 'FINISHED',
  episodes: 28,
  duration: 24,
  averageScore: 92,
  meanScore: 91,
  popularity: 500000,
  favourites: 80000,
  genres: ['Adventure', 'Drama', 'Fantasy'],
  isAdult: false,
  startDate: { year: 2023, month: 9, day: 29 },
  studios: { nodes: [{ name: 'Madhouse' }] },
};

export const untitledRaw: AniListMedia = {
  ...frierenRaw,
  id: 999999999,
  title: { romaji: null, english: null, native: null },
};

export function anilistPageResponse(
  media: AniListMedia[],
  pageInfo: Partial<{
    currentPage: number;
    lastPage: number;
    hasNextPage: boolean;
    total: number;
    perPage: number;
  }> = {},
): { data: { Page: { pageInfo: Record<string, unknown>; media: AniListMedia[] } } } {
  return {
    data: {
      Page: {
        pageInfo: {
          currentPage: 1,
          lastPage: 1,
          hasNextPage: false,
          total: media.length,
          perPage: 30,
          ...pageInfo,
        },
        media,
      },
    },
  };
}
