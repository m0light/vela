import type { AppErrorCode } from '@/lib/strings';

/** A credential the TMDB proxy can authenticate with. */
export type TmdbAuth = { kind: 'key'; apiKey: string } | { kind: 'token'; token: string };

export type TmdbCredentialSource = 'keychain' | 'builtin' | 'none';

function present(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

/**
 * Credentials compiled into the bundle from `.env` at build time (see
 * `.env.example`). The v4 read token wins because it travels as a header
 * instead of a query string.
 */
export function builtinTmdbAuth(): TmdbAuth | null {
  const token = present(import.meta.env.VELA_TMDB_READ_TOKEN);
  if (token) return { kind: 'token', token };
  const apiKey = present(import.meta.env.VELA_TMDB_API_KEY);
  if (apiKey) return { kind: 'key', apiKey };
  return null;
}

/** TMDB read access tokens are JWTs; v3 keys are short alphanumeric strings. */
export function authFromCredential(value: string): TmdbAuth {
  const trimmed = value.trim();
  return trimmed.startsWith('eyJ') && trimmed.split('.').length === 3
    ? { kind: 'token', token: trimmed }
    : { kind: 'key', apiKey: trimmed };
}

/** Shape check only; the network check lives in `validateTmdbKey`. */
export function isValidTmdbCredential(value: string): boolean {
  const trimmed = value.trim();
  if (/^[A-Za-z0-9]{16,}$/.test(trimmed)) return true;
  return /^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(trimmed);
}

/** Maps HTTP failures to the codes the UI already knows how to surface. */
export function tmdbErrorCode(status: number): AppErrorCode {
  if (status === 401 || status === 403) return 'invalid_key';
  if (status === 404) return 'not_found';
  if (status === 429) return 'rate_limited';
  if (status >= 500 && status <= 599) return 'upstream';
  return 'server';
}

export function parseRetryAfter(value: string | null): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value.trim());
  if (Number.isInteger(seconds) && seconds >= 0 && seconds <= 300) return seconds;
  return undefined;
}
