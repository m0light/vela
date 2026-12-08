import { describe, expect, it } from 'vitest';
import { rankOnlineTracks, type RankableSubtitleTrack } from './ranking';

function track(
  id: string,
  language: string,
  release: string | null,
  downloadCount = 10,
): RankableSubtitleTrack {
  return { id, language, release, downloadCount, hearingImpaired: false };
}

describe('rankOnlineTracks', () => {
  it('keeps Arabic ahead of English even when English has more downloads', () => {
    const ranked = rankOnlineTracks(
      [
        track('en', 'en', 'Inception.2010.1080p.BluRay', 900_000),
        track('ar', 'ar', 'Inception.2010.1080p.WEB-DL', 20),
      ],
      { titles: ['Inception'], year: '2010' },
    );
    expect(ranked.map((item) => item.id)).toEqual(['ar', 'en']);
  });

  it('scores a release containing the title and year above a generic release', () => {
    const ranked = rankOnlineTracks(
      [
        track('generic', 'en', 'English', 100_000),
        track('matching', 'en', 'Inception.2010.1080p.BluRay.x264', 5),
      ],
      { titles: ['Inception'], year: '2010' },
    );
    expect(ranked.map((item) => item.id)).toEqual(['matching', 'generic']);
  });

  it('keeps the original order when scores tie', () => {
    const ranked = rankOnlineTracks(
      [track('first', 'en', null, 10), track('second', 'en', null, 10)],
      { titles: [], year: null },
    );
    expect(ranked.map((item) => item.id)).toEqual(['first', 'second']);
  });
});
