import { describe, expect, it } from 'vitest';
import type { ProgressRow } from '@/lib/db/types';
import { isComplete, resumeAt, shouldSaveProgress } from './progress';

function row(positionSeconds: number, durationSeconds = 1000): ProgressRow {
  return {
    profileId: 1,
    mediaType: 'movie',
    tmdbId: 550,
    season: 0,
    episode: 0,
    positionSeconds,
    durationSeconds,
    updatedAt: '2026-11-21T00:00:00Z',
  };
}

describe('resumeAt', () => {
  it('starts from zero without progress', () => {
    expect(resumeAt(undefined, 1000)).toBe(0);
  });

  it('ignores positions under 30 seconds', () => {
    expect(resumeAt(row(29), 1000)).toBe(0);
    expect(resumeAt(row(30), 1000)).toBe(30);
  });

  it('ignores the final minute of the recorded or current duration', () => {
    expect(resumeAt(row(941, 1000), 1000)).toBe(0);
    expect(resumeAt(row(600, 1000), 640)).toBe(0);
    expect(resumeAt(row(600, 1000), 1000)).toBe(600);
  });
});

describe('completion', () => {
  it('marks complete at 95%', () => {
    expect(isComplete(949, 1000)).toBe(false);
    expect(isComplete(950, 1000)).toBe(true);
    expect(isComplete(10, 0)).toBe(false);
  });

  it('does not persist completed progress', () => {
    expect(shouldSaveProgress(120, 1000)).toBe(true);
    expect(shouldSaveProgress(960, 1000)).toBe(false);
    expect(shouldSaveProgress(0, 1000)).toBe(false);
  });
});
