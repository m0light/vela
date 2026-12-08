import { describe, expect, it } from 'vitest';
import { activeTextTrackCueText } from './embedded';

/**
 * The overlay samples embedded cues every 80 ms. This used to re-run the
 * `cleanCueText` regex chain over every cue that had already ended on each
 * sample: ~776 ms for 100 late-film scans of a 4,000-cue track on a desktop,
 * which is enough main-thread work to drop video frames. The scan must stay
 * numeric except for the cues actually rendered.
 */

function fakeTrack(count: number): TextTrack {
  const cues = Array.from({ length: count }, (_, index) => ({
    startTime: index * 1.8,
    endTime: index * 1.8 + 1.5,
    text: 'The <i>quick</i> brown fox &amp; a <b>lazy</b> dog\njumps over the fence',
  }));

  return { cues } as unknown as TextTrack;
}

describe('activeTextTrackCueText performance', () => {
  it('keeps a late-film scan cheap', () => {
    const track = fakeTrack(4000);
    const samples = 100;
    // Every cue except the last few has ended at this point.
    const time = 7000;

    const started = performance.now();
    for (let index = 0; index < samples; index += 1) {
      activeTextTrackCueText(track, time + index * 0.01);
    }
    const elapsed = performance.now() - started;

    // The cleaned implementation is <10 ms here; the old scan was ~776 ms.
    expect(elapsed).toBeLessThan(500);
  });

  it('still returns the cleaned active cue text', () => {
    const track = fakeTrack(4000);

    expect(activeTextTrackCueText(track, 1000 * 1.8 + 0.5)).toBe(
      'The quick brown fox & a lazy dog\njumps over the fence',
    );
  });
});
