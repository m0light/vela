import { describe, expect, it } from 'vitest';
import { baseScore, cleanTitle, seasonFromTitle, stripSeasonMarkers } from './titles';

describe('stripSeasonMarkers', () => {
  it('folds split final-season parts onto the franchise title', () => {
    expect(stripSeasonMarkers('Attack on Titan: The Final Season Part 3')).toBe('attack on titan');
    expect(stripSeasonMarkers('Attack on Titan: Final Season, Part 1')).toBe('attack on titan');
    expect(stripSeasonMarkers('Attack on Titan Season 3 Part 2')).toBe('attack on titan');
  });

  it('strips ordinal and numeric season wording', () => {
    expect(stripSeasonMarkers('Jujutsu Kaisen 2nd Season')).toBe('jujutsu kaisen');
    expect(stripSeasonMarkers('Frieren: Beyond Journey’s End Season 2')).toBe(
      'frieren beyond journeys end',
    );
  });

  it('keeps a title that only looks numeric', () => {
    expect(stripSeasonMarkers('Mob Psycho 100')).toBe('mob psycho 100');
    expect(stripSeasonMarkers('Baccano!')).toBe('baccano');
  });

  it('keeps native-script letters so a localized title can still match', () => {
    expect(stripSeasonMarkers('おーばーふろぉ')).toBe('おーばーふろぉ');
    expect(stripSeasonMarkers('الفيضان')).toBe('الفيضان');
    expect(baseScore(cleanTitle('おーばーふろぉ'), cleanTitle('おーばーふろぉ'))).toBe(100);
  });
});

describe('seasonFromTitle', () => {
  it('prefers an explicit season number over a part number', () => {
    expect(seasonFromTitle('Attack on Titan Season 3 Part 2')).toBe(3);
  });

  it('reads a final-season part when no season number is present', () => {
    expect(seasonFromTitle('Attack on Titan: Final Season, Part 2')).toBe(2);
  });

  it('prefers an ordinal season over a trailing part number', () => {
    expect(seasonFromTitle('Jujutsu Kaisen 3rd Season: The Culling Game Part 1')).toBe(3);
  });
});
