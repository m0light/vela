import { describe, expect, it } from 'vitest';
import { strings } from '@/lib/strings';
import {
  browseStateSignature,
  compactDiscoverQuery,
  describeBrowseState,
  emptyBrowseState,
  hasStructuralFilters,
  readBrowseState,
  structuralFilterCount,
  toDiscoverQuery,
  updateBrowseState,
  writeBrowseState,
} from './browse-filters';
import { decadeOptions } from './browse-filters';

function parse(query: string) {
  return readBrowseState(new URLSearchParams(query), { type: 'movie' });
}

describe('readBrowseState', () => {
  it('parses the full refine state from a shared URL', () => {
    const state = parse(
      'genre=28,35&match=all&without=27&decade=1990&rating=8&votes=5000&runtime=90&lang=ja&origin=JP&providers=8,9&sort=vote_average.desc&source=catalog&dir=asc&hideSeen=1',
    );

    expect(state.genres).toEqual([28, 35]);
    expect(state.genreMatch).toBe('all');
    expect(state.excludeGenre).toBe(27);
    expect(state.decade).toBe(1990);
    expect(state.rating).toBe(8);
    expect(state.minVotes).toBe(5000);
    expect(state.runtimeMax).toBe(90);
    expect(state.language).toBe('ja');
    expect(state.country).toBe('JP');
    expect(state.providers).toEqual([8, 9]);
    expect(state.sort).toBe('top');
    expect(state.source).toBe('catalog');
    expect(state.dir).toBe('asc');
    expect(state.hideSeen).toBe(true);
    expect(state.hideDisliked).toBe(false);
  });

  it('drops values the options no longer offer', () => {
    const state = parse(
      'rating=3&runtime=15&lang=xx&origin=XX&decade=1993&votes=4&genre=-1,28,abc',
    );

    expect(state.rating).toBeUndefined();
    expect(state.runtimeMax).toBeUndefined();
    expect(state.language).toBeUndefined();
    expect(state.country).toBeUndefined();
    expect(state.decade).toBeUndefined();
    expect(state.minVotes).toBeUndefined();
    expect(state.genres).toEqual([28]);
  });

  it('ignores series-only filters on movies', () => {
    const state = parse('status=returning&tvtype=miniseries&network=213');
    expect(state.status).toBeUndefined();
    expect(state.seriesType).toBeUndefined();
    expect(state.network).toBeUndefined();
  });

  it('keeps grossing out of series sorts', () => {
    const state = readBrowseState(new URLSearchParams('sort=grossing'), { type: 'tv' });
    expect(state.sort).toBeUndefined();
  });

  it('reads the series facets on the series page', () => {
    const state = readBrowseState(
      new URLSearchParams('status=returning&tvtype=miniseries&network=213'),
      { type: 'tv' },
    );
    expect(state.status).toBe(0);
    expect(state.seriesType).toBe(2);
    expect(state.network).toBe(213);
  });
});

describe('writeBrowseState', () => {
  it('round-trips a state and omits defaults', () => {
    const state = {
      ...emptyBrowseState(),
      genres: [28],
      decade: 1990,
      rating: 8,
      providers: [8],
      hideDisliked: true,
    };
    const query = writeBrowseState(state).toString();
    expect(query).toContain('genre=28');
    expect(query).toContain('decade=1990');
    expect(query).toContain('rating=8');
    expect(query).toContain('providers=8');
    expect(query).toContain('hideDisliked=1');
    expect(query).not.toContain('match=');
    expect(readBrowseState(new URLSearchParams(query), { type: 'movie' })).toMatchObject({
      genres: [28],
      decade: 1990,
      rating: 8,
      providers: [8],
      hideDisliked: true,
    });
  });

  it('keeps a stable signature for the scroll effect', () => {
    const state = { ...emptyBrowseState(), genres: [28, 35] };
    expect(browseStateSignature(state)).toBe(writeBrowseState(state).toString());
    expect(browseStateSignature(state)).toBe(browseStateSignature({ ...state }));
  });
});

describe('updateBrowseState', () => {
  it('keeps year and decade mutually exclusive', () => {
    const withDecade = updateBrowseState(emptyBrowseState(), { decade: 1990 });
    const withYear = updateBrowseState(withDecade, { year: 1994 });
    expect(withYear.year).toBe(1994);
    expect(withYear.decade).toBeUndefined();

    const backToDecade = updateBrowseState(withYear, { decade: 2000 });
    expect(backToDecade.decade).toBe(2000);
    expect(backToDecade.year).toBeUndefined();
  });

  it('drops a chart-only sort when a structural filter arrives', () => {
    const charted = { ...emptyBrowseState(), sort: 'ranking' as const, source: 'chart' as const };
    const filtered = updateBrowseState(charted, { genres: [28] });
    expect(filtered.sort).toBeUndefined();
    expect(filtered.source).toBe('chart');
  });

  it('leaves the sort alone for non-structural changes', () => {
    const charted = { ...emptyBrowseState(), sort: 'ranking' as const };
    const hidden = updateBrowseState(charted, { hideSeen: true });
    expect(hidden.sort).toBe('ranking');
  });
});

describe('toDiscoverQuery', () => {
  it('maps every structural facet onto the discover query', () => {
    const state = {
      ...emptyBrowseState(),
      genres: [18, 80],
      genreMatch: 'all' as const,
      excludeGenre: 16,
      decade: 1990,
      rating: 8,
      minVotes: 5000,
      runtimeMax: 90,
      language: 'ja',
      country: 'JP',
      providers: [8, 9],
      status: 0,
      seriesType: 4,
      network: 213,
      sort: 'newest' as const,
    };

    expect(toDiscoverQuery(state, 'tv', { includeRating: true })).toEqual({
      genres: [18, 80],
      genreMatch: 'all',
      excludeGenres: [16],
      yearFrom: 1990,
      yearTo: 1999,
      rating: 8,
      minVotes: 5000,
      runtimeMax: 90,
      language: 'ja',
      country: 'JP',
      providers: [8, 9],
      status: 0,
      seriesType: 4,
      network: 213,
      sort: 'first_air_date.desc',
    });
  });

  it('keeps the rating filter local when IMDb owns it', () => {
    const state = { ...emptyBrowseState(), rating: 8, language: 'en' };
    const query = toDiscoverQuery(state, 'movie', { includeRating: false });
    expect(query.rating).toBeUndefined();
    expect(query.language).toBe('en');
  });

  it('stays empty for the default page so the popular endpoint is used', () => {
    expect(toDiscoverQuery(emptyBrowseState(), 'movie')).toEqual({});
  });

  it('merges the genre page base filters', () => {
    const query = toDiscoverQuery(emptyBrowseState(), 'movie', {
      base: { genre: 18 },
      includeRating: true,
    });
    expect(query.genre).toBe(18);
    expect(query.sort).toBe('popularity.desc');
  });

  it('compacts empty arrays and undefined out of query keys', () => {
    expect(compactDiscoverQuery({ genres: [], providers: [], year: 2000 })).toEqual({
      year: 2000,
    });
  });
});

describe('filter descriptions', () => {
  it('counts structural filters but not the sort or view toggles', () => {
    const state = {
      ...emptyBrowseState(),
      genres: [28, 35],
      rating: 8,
      hideSeen: true,
      sort: 'newest' as const,
    };
    expect(structuralFilterCount(state)).toBe(2);
    expect(hasStructuralFilters(state)).toBe(true);
    expect(hasStructuralFilters({ ...emptyBrowseState(), hideSeen: true })).toBe(false);
  });

  it('names a saved view from its filters', () => {
    const label = describeBrowseState(
      {
        ...emptyBrowseState(),
        genres: [18],
        decade: 1990,
        rating: 8,
        language: 'ja',
        providers: [8],
      },
      {
        genres: [{ id: 18, name: 'Drama' }],
        providers: [{ id: 8, name: 'Netflix' }],
      },
    );
    expect(label).toContain('Drama');
    expect(label).toContain('1990s');
    expect(label).toContain('8+');
    expect(label).toContain('Japanese');
    expect(label).toContain('Netflix');
  });

  it('falls back to a custom view name when nothing is selected', () => {
    expect(describeBrowseState(emptyBrowseState(), { genres: [], providers: [] })).toBe(
      strings.browse.customView,
    );
  });

  it('keeps an off-list decade from a shared link at the top of the options', () => {
    const options = decadeOptions({ ...emptyBrowseState(), decade: 1930 });
    expect(options[0]).toBe(1930);
  });
});
