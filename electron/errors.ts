/**
 * Errors that cross the IPC boundary. The renderer maps `code` onto user-facing
 * copy (`src/lib/errors.ts`), so the payload only needs the stable code, a
 * developer-facing message and an optional retry hint.
 */
export interface CmdErrorPayload {
  code: string;
  message: string;
  retryAfter?: number;
}

export class CmdError extends Error {
  readonly code: string;
  readonly retryAfter?: number;

  constructor(code: string, message: string, retryAfter?: number) {
    super(message);
    this.name = 'CmdError';
    this.code = code;
    if (retryAfter !== undefined) this.retryAfter = retryAfter;
  }
}

function newCode(code: string, message: string, retryAfter?: number): CmdError {
  return new CmdError(code, message, retryAfter);
}

export const errors = {
  invalidInput: (message = 'Invalid input') => newCode('invalid_input', message),
  missingKey: () => newCode('missing_key', 'No TMDB key configured'),
  missingSubtitleKey: () => newCode('missing_subtitle_key', 'No OpenSubtitles key configured'),
  missingSubtitleAccount: () =>
    newCode('missing_subtitle_account', 'No OpenSubtitles account configured'),
  invalidSubtitleAccount: () =>
    newCode('invalid_subtitle_account', 'OpenSubtitles rejected the account'),
  subtitleQuota: (retryAfter?: number) =>
    newCode('subtitle_quota_exceeded', 'The OpenSubtitles download limit was reached', retryAfter),
  invalidKey: () => newCode('invalid_key', 'The credential was rejected'),
  notFound: () => newCode('not_found', 'The resource does not exist'),
  rateLimited: (retryAfter = 30) =>
    newCode('rate_limited', 'Upstream is rate-limiting requests', retryAfter),
  upstream: (message = 'The upstream service is unavailable') => newCode('upstream', message),
  network: (message = 'Could not reach the network') => newCode('network', message),
  server: (message = 'The upstream returned an unexpected response') => newCode('server', message),
  unavailable: (message = 'This feature is unavailable') => newCode('unavailable', message),
  unsafeUrl: () => newCode('unsafe_url', 'That link is not allowed to open'),
};

export function toPayload(error: unknown): CmdErrorPayload {
  if (error instanceof CmdError) {
    const payload: CmdErrorPayload = { code: error.code, message: error.message };
    if (error.retryAfter !== undefined) payload.retryAfter = error.retryAfter;
    return payload;
  }
  return {
    code: 'unknown',
    message: error instanceof Error ? error.message : 'Unexpected desktop error',
  };
}
