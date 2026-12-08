import { describe, expect, it } from 'vitest';
import { isContinueStatus, isDormantStatus, statusAfterPlayback } from './status';

describe('library status rules', () => {
  it('promotes untracked and planned titles to watching on playback', () => {
    expect(statusAfterPlayback(null)).toBe('watching');
    expect(statusAfterPlayback(undefined)).toBe('watching');
    expect(statusAfterPlayback('planned')).toBe('watching');
    expect(statusAfterPlayback('watching')).toBe('watching');
  });

  it('never overrides a finished or dropped title', () => {
    expect(statusAfterPlayback('completed')).toBeNull();
    expect(statusAfterPlayback('dropped')).toBeNull();
  });

  it('keeps planned, finished and dropped titles out of Continue', () => {
    expect(isContinueStatus(undefined)).toBe(true);
    expect(isContinueStatus(null)).toBe(true);
    expect(isContinueStatus('watching')).toBe(true);
    expect(isContinueStatus('planned')).toBe(false);
    expect(isContinueStatus('completed')).toBe(false);
    expect(isContinueStatus('dropped')).toBe(false);
  });

  it('treats finished and dropped as dormant shelves', () => {
    expect(isDormantStatus('completed')).toBe(true);
    expect(isDormantStatus('dropped')).toBe(true);
    expect(isDormantStatus('watching')).toBe(false);
    expect(isDormantStatus('planned')).toBe(false);
    expect(isDormantStatus(null)).toBe(false);
  });
});
