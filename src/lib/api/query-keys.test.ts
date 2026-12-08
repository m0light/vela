import { describe, expect, it } from 'vitest';
import { qk } from './query-keys';

describe('locale-dependent query keys', () => {
  it('includes language in every metadata key', () => {
    expect(qk.trending('week', 'US', 'en-US')).toContain('en-US');
    expect(qk.list('popular', 'movie', 1, 'US', 'en-US')).toContain('en-US');
    expect(qk.infiniteList('popular', 'tv', 'US', 'en-US')).toContain('en-US');
    expect(qk.title('movie', 550, 'en-US')).toContain('en-US');
    expect(qk.season(1399, 1, 'en-US')).toContain('en-US');
    expect(qk.availability('movie', 550, 'US', 'en-US')).toContain('en-US');
  });

  it('changes when the language changes so React Query refetches', () => {
    expect(qk.trending('week', 'US', 'en-US')).not.toEqual(qk.trending('week', 'US', 'de-DE'));
    expect(qk.title('movie', 550, 'en-US')).not.toEqual(qk.title('movie', 550, 'de-DE'));
    expect(qk.season(1399, 1, 'en-US')).not.toEqual(qk.season(1399, 1, 'de-DE'));
  });

  it('keeps adult and safe result caches separate', () => {
    expect(qk.title('tv', 95897, 'en-US', true)).not.toEqual(qk.title('tv', 95897, 'en-US', false));
    expect(qk.related('tv', 95897, 'en-US', true)).not.toEqual(
      qk.related('tv', 95897, 'en-US', false),
    );
    expect(qk.imdbRelated('tt14962432', 'en-US', true)).not.toEqual(
      qk.imdbRelated('tt14962432', 'en-US', false),
    );
    expect(qk.infiniteSearch('overflow', 'US', 'en-US', true)).not.toEqual(
      qk.infiniteSearch('overflow', 'US', 'en-US', false),
    );
  });
});
