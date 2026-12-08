import { describe, expect, it } from 'vitest';
import { offlineByType, offlineCatalog, offlineTrending } from './catalog';

describe('offline sample catalog', () => {
  it('bundles at least ten keyless demo titles', () => {
    expect(offlineCatalog.length).toBeGreaterThanOrEqual(10);
    expect(offlineCatalog.every((item) => item.title && item.year && !item.adult)).toBe(true);
  });

  it('maps genres to stable ids and never claims artwork', () => {
    const general = offlineCatalog.find((item) => item.title === 'The General');
    expect(general?.genreIds).toContain(35);
    expect(offlineCatalog.every((item) => item.posterPath === null)).toBe(true);
  });

  it('filters by media type and limits trending', () => {
    expect(offlineByType('movie').every((item) => item.mediaType === 'movie')).toBe(true);
    expect(offlineByType('tv').every((item) => item.mediaType === 'tv')).toBe(true);
    expect(offlineTrending().length).toBeLessThanOrEqual(8);
  });
});
