/**
 * Failure classification for the OpenSubtitles REST API.
 *
 * `/download` uses `406 Not Acceptable` for several very different problems:
 * the daily download allowance, an expired token and an unknown file id. The
 * response body is the only way to tell them apart, so the main process maps it
 * onto stable app errors instead of reporting one generic "download failed".
 */

const MAX_RETRY_SECONDS = 7 * 24 * 60 * 60;

export type OpenSubtitlesFailureKind =
  'quota' | 'invalid-token' | 'invalid-file' | 'rate-limited' | 'unknown';

export interface OpenSubtitlesFailure {
  kind: OpenSubtitlesFailureKind;
  /** Seconds until the day's allowance resets, when the API supplies it. */
  retryAfter?: number;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null;
}

/**
 * Turns OpenSubtitles' human-readable reset window ("13 hours and 13 minutes")
 * into seconds. `reset_time_utc` is not used first because the API's clock can
 * be hours ahead of the local machine.
 */
export function parseResetSeconds(value: unknown): number | undefined {
  if (typeof value !== 'string') return undefined;

  const units: Array<[RegExp, number]> = [
    [/(\d+)\s*days?/i, 24 * 60 * 60],
    [/(\d+)\s*(?:hours?|hrs?)/i, 60 * 60],
    [/(\d+)\s*(?:minutes?|mins?)/i, 60],
    [/(\d+)\s*(?:seconds?|secs?)/i, 1],
  ];

  let seconds = 0;
  let found = false;
  for (const [pattern, unit] of units) {
    const match = pattern.exec(value);
    if (!match) continue;
    const amount = Number(match[1]);
    if (!Number.isFinite(amount)) continue;
    seconds += amount * unit;
    found = true;
  }

  return found ? Math.min(seconds, MAX_RETRY_SECONDS) : undefined;
}

function secondsUntil(value: unknown): number | undefined {
  if (typeof value !== 'string') return undefined;
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return undefined;
  const seconds = Math.ceil((timestamp - Date.now()) / 1000);
  if (seconds < 0) return 0;
  return Math.min(seconds, MAX_RETRY_SECONDS);
}

function quotaError(record: Record<string, unknown> | null): OpenSubtitlesFailure {
  const retryAfter = parseResetSeconds(record?.reset_time) ?? secondsUntil(record?.reset_time_utc);
  return retryAfter === undefined ? { kind: 'quota' } : { kind: 'quota', retryAfter };
}

/** Classifies the response body of a failed OpenSubtitles request. */
export function classifyOpenSubtitlesFailure(
  status: number,
  payload: unknown,
): OpenSubtitlesFailure {
  const record = asRecord(payload);
  const message = typeof record?.message === 'string' ? record.message : '';
  const errorCode = typeof record?.error_code === 'string' ? record.error_code : '';
  const remaining = typeof record?.remaining === 'number' ? record.remaining : null;

  // Some API-key/account combinations return the quota message with a 401, so
  // quota detection has to run before the invalid-token checks.
  if (
    (remaining !== null && remaining <= 0) ||
    /quota|allowed\s+\d+\s+subtitles|download limit|too many downloads/i.test(message)
  ) {
    return quotaError(record);
  }

  if (status === 401 || errorCode === 'invalid_token' || /invalid token/i.test(message)) {
    return { kind: 'invalid-token' };
  }

  if (status === 406 && /invalid file_id/i.test(message)) {
    return { kind: 'invalid-file' };
  }

  if (status === 429) return { kind: 'rate-limited' };

  return { kind: 'unknown' };
}
