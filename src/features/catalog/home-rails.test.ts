import { describe, expect, it } from 'vitest';
import { dedupeRails, mediaKey } from './home-rails';
import type { HomeRail } from './use-home-catalog';
import type { MediaSummary } from '@/lib/types';

function item(id: number, mediaType: 'movie' | 'tv' = 'movie'): MediaSummary {
  return {
    id,
    mediaType,
    title: `Title ${id}`,
    overview: '',
    posterPath: null,
    backdropPath: null,
    year: null,
    voteAverage: 0,
    voteCount: 0,
    genreIds: [],
    popularity: 0,
    adult: false,
  };
}

function rail(title: string, items: MediaSummary[]): HomeRail {
  return { title, items, seeAllTo: '/movies', isSample: false };
}

describe('home rails', () => {
  it('uses one key shape for hero, Continue and rails', () => {
    expect(mediaKey(item(550))).toBe('movie:550');
    expect(mediaKey(item(1399, 'tv'))).toBe('tv:1399');
  });

  it('removes reserved titles and repeats across rails', () => {
    const rails = [
      rail('Trending', [item(1), item(2)]),
      rail('Popular', [item(2), item(3), item(1)]),
      rail('Top rated', [item(4)]),
    ];

    const deduped = dedupeRails(rails, new Set(['movie:1']));

    expect(deduped.map((entry) => entry.title)).toEqual(['Trending', 'Popular', 'Top rated']);
    expect(deduped[0]?.items.map((entry) => entry.id)).toEqual([2]);
    expect(deduped[1]?.items.map((entry) => entry.id)).toEqual([3]);
    expect(deduped[2]?.items.map((entry) => entry.id)).toEqual([4]);
  });

  it('drops empty rails and caps each rail', () => {
    const rails = [
      rail('Everything is reserved', [item(1)]),
      rail('Fresh', [item(2), item(3), item(4)]),
    ];

    const deduped = dedupeRails(rails, new Set(['movie:1']), 2);

    expect(deduped).toHaveLength(1);
    expect(deduped[0]?.items.map((entry) => entry.id)).toEqual([2, 3]);
  });
});
