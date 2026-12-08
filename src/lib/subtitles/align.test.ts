import { describe, expect, it } from 'vitest';
import { alignSubtitleCues } from './align';
import type { SubtitleCue } from './types';

function cues(starts: readonly number[]): SubtitleCue[] {
  return starts.map((start, index) => ({
    start,
    end: start + 2,
    text: `line ${index}`,
  }));
}

const referenceStarts = [10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80];

describe('alignSubtitleCues', () => {
  it('finds the constant displacement between two cue timelines', () => {
    const target = cues(referenceStarts.map((start) => start - 2.3));
    const alignment = alignSubtitleCues({ cues: cues(referenceStarts), offsetMs: 0 }, target);

    expect(alignment?.offsetMs).toBe(2300);
    expect(alignment?.confidence).toBe(1);
  });

  it('includes the reference track offset in the result', () => {
    // The reference displays 2s late, the target needs 7s to match it.
    const target = cues(referenceStarts.map((start) => start - 5));
    const alignment = alignSubtitleCues({ cues: cues(referenceStarts), offsetMs: 2000 }, target);

    expect(alignment?.offsetMs).toBe(7000);
    expect(alignment?.confidence).toBe(1);
  });

  it('handles a target with fewer, merged cues', () => {
    const merged = referenceStarts
      .filter((_, index) => index % 2 === 0)
      .map((start) => start - 2.3);
    const alignment = alignSubtitleCues({ cues: cues(referenceStarts), offsetMs: 0 }, cues(merged));

    expect(alignment?.offsetMs).toBe(2300);
    expect(alignment?.confidence).toBe(1);
  });

  it('reports lower confidence when the target changes timing mid-file', () => {
    const target = referenceStarts.map((start, index) => (index < 8 ? start - 2.3 : start));
    const alignment = alignSubtitleCues({ cues: cues(referenceStarts), offsetMs: 0 }, cues(target));

    expect(alignment?.confidence).toBeLessThan(0.6);
  });

  it('returns null when there are not enough cues to compare', () => {
    expect(alignSubtitleCues({ cues: cues([10, 20]), offsetMs: 0 }, cues([8, 18]))).toBeNull();
  });
});
