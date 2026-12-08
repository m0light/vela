import { describe, expect, it } from 'vitest';
import { strings } from '@/lib/strings';
import { animeFormatLabel } from './labels';

describe('animeFormatLabel', () => {
  it('maps every AniList format and handles null', () => {
    expect(animeFormatLabel('TV')).toBe(strings.anime.formats.tv);
    expect(animeFormatLabel('OVA')).toBe(strings.anime.formats.ova);
    expect(animeFormatLabel(null)).toBeNull();
  });
});
