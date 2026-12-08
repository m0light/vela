import { describe, expect, it } from 'vitest';
import { isAllowedExternalUrl } from './provider-policy';

describe('external link policy', () => {
  it('allows the AniList entry page and rejects look-alike hosts', () => {
    expect(isAllowedExternalUrl('https://anilist.co/anime/154587')).toBe(true);
    expect(isAllowedExternalUrl('https://www.anilist.co/anime/154587')).toBe(true);
    expect(isAllowedExternalUrl('https://anilist.co.evil.test/anime/154587')).toBe(false);
    expect(isAllowedExternalUrl('http://anilist.co/anime/154587')).toBe(false);
  });
});
