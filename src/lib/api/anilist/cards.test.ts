import { describe, expect, it } from 'vitest';
import { frierenRaw, untitledRaw } from '@/test/fixtures/anilist';
import { dedupeAnimeCards, mapAnimeCards } from './cards';
import { mapAnime, toMediaSummary } from './mappers';
import type { AnimeSummary } from './types';

const toMedia = (anime: AnimeSummary) => toMediaSummary(anime, { mediaType: 'tv', tmdbId: 209867 });

describe('anime card mapping', () => {
  it('maps bundled ids and leaves unknown ids unmapped without searching', async () => {
    const [frieren, unknown] = await mapAnimeCards([mapAnime(frierenRaw), mapAnime(untitledRaw)], {
      allowSearch: false,
    });

    expect(frieren?.media).toMatchObject({ mediaType: 'tv', id: 209867 });
    expect(unknown?.media).toBeNull();
  });

  it('keeps the higher-popularity card when two entries hit one TMDB title', () => {
    const low = mapAnime({ ...frierenRaw, id: 2, popularity: 10 });
    const high = mapAnime({ ...frierenRaw, id: 3, popularity: 50 });
    const cards = [
      { anime: low, media: { ...toMedia(low), popularity: 10 } },
      { anime: high, media: { ...toMedia(high), popularity: 50 } },
    ];
    expect(dedupeAnimeCards(cards)).toHaveLength(1);
    expect(dedupeAnimeCards(cards)[0]?.anime.popularity).toBe(50);
  });
});
