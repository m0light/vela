import { describe, expect, it } from 'vitest';
import { classifyOpenSubtitlesFailure, parseResetSeconds } from './opensubtitles-response';

describe('parseResetSeconds', () => {
  it('reads the human-readable reset window', () => {
    expect(parseResetSeconds('13 hours and 13 minutes')).toBe(13 * 3600 + 13 * 60);
    expect(parseResetSeconds('1 hour')).toBe(3600);
    expect(parseResetSeconds('59 minutes')).toBe(59 * 60);
    expect(parseResetSeconds('2 days and 3 hours')).toBe(2 * 86400 + 3 * 3600);
  });

  it('ignores unusable values', () => {
    expect(parseResetSeconds(undefined)).toBeUndefined();
    expect(parseResetSeconds('')).toBeUndefined();
    expect(parseResetSeconds('soon')).toBeUndefined();
    expect(parseResetSeconds(12)).toBeUndefined();
  });
});

describe('classifyOpenSubtitlesFailure', () => {
  it('recognises an exhausted quota and keeps the reset window', () => {
    expect(
      classifyOpenSubtitlesFailure(406, {
        requests: 21,
        remaining: -1,
        message:
          'You have downloaded your allowed 20 subtitles for 24h.Your quota will be renewed in 13 hours and 13 minutes',
        reset_time: '13 hours and 13 minutes',
        reset_time_utc: '2026-12-01T00:00:00.000Z',
      }),
    ).toEqual({ kind: 'quota', retryAfter: 13 * 3600 + 13 * 60 });
  });

  it('recognises quota messages that arrive with a 401', () => {
    expect(
      classifyOpenSubtitlesFailure(401, {
        message: 'You have downloaded your allowed 20 subtitles for 24h.',
        reset_time: '11 hours and 02 minutes',
      }),
    ).toEqual({ kind: 'quota', retryAfter: 11 * 3600 + 2 * 60 });
  });

  it('falls back to reset_time_utc when the window is missing', () => {
    const reset = new Date(Date.now() + 90 * 60 * 1000).toISOString();
    const failure = classifyOpenSubtitlesFailure(406, {
      remaining: 0,
      reset_time_utc: reset,
    });
    expect(failure.kind).toBe('quota');
    expect(failure.retryAfter).toBeGreaterThan(89 * 60);
    expect(failure.retryAfter).toBeLessThanOrEqual(90 * 60);
  });

  it('recognises expired tokens and unknown files', () => {
    expect(
      classifyOpenSubtitlesFailure(401, { error_code: 'invalid_token', message: 'invalid token' }),
    ).toEqual({ kind: 'invalid-token' });
    expect(classifyOpenSubtitlesFailure(406, { message: 'Invalid file_id' })).toEqual({
      kind: 'invalid-file',
    });
  });

  it('leaves other failures for the generic status mapper', () => {
    expect(classifyOpenSubtitlesFailure(406, { message: 'Something else' })).toEqual({
      kind: 'unknown',
    });
    expect(classifyOpenSubtitlesFailure(429, { message: 'Too many requests' })).toEqual({
      kind: 'rate-limited',
    });
    expect(classifyOpenSubtitlesFailure(500, null)).toEqual({ kind: 'unknown' });
  });
});
