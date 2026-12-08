import { describe, expect, it } from 'vitest';
import {
  normalizeSubtitleLanguage,
  sortBySubtitleLanguage,
  subtitleLanguageRank,
} from './languages';

describe('subtitle languages', () => {
  it('normalizes the tags OpenSubtitles and HLS use', () => {
    expect(normalizeSubtitleLanguage('ar')).toBe('ar');
    expect(normalizeSubtitleLanguage('ara')).toBe('ar');
    expect(normalizeSubtitleLanguage('Arabic')).toBe('ar');
    expect(normalizeSubtitleLanguage('ar-SA')).toBe('ar');
    expect(normalizeSubtitleLanguage('en_GB')).toBe('en');
    expect(normalizeSubtitleLanguage('eng')).toBe('en');
    expect(normalizeSubtitleLanguage('English')).toBe('en');
    expect(normalizeSubtitleLanguage('fr')).toBe('fr');
    expect(normalizeSubtitleLanguage(null)).toBe('');
  });

  it('ranks Arabic first and English second', () => {
    expect(subtitleLanguageRank('ar')).toBe(0);
    expect(subtitleLanguageRank('en')).toBe(1);
    expect(subtitleLanguageRank('fr')).toBe(2);
    expect(subtitleLanguageRank('')).toBe(2);
  });

  it('sorts stably inside each language', () => {
    const sorted = sortBySubtitleLanguage([
      { language: 'fr', id: 'fr' },
      { language: 'en', id: 'en-1' },
      { language: 'ar', id: 'ar' },
      { language: 'en', id: 'en-2' },
    ]);
    expect(sorted.map((item) => item.id)).toEqual(['ar', 'en-1', 'en-2', 'fr']);
  });
});
