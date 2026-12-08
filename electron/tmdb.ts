import { CmdError, errors } from './errors';
import { builtinApiKey, builtinReadToken } from './env';
import { readSecret } from './secrets';
import { log } from './log';

/**
 * TMDB proxy. The renderer only supplies a relative path; the base URL and the
 * credential are added here so a compromised renderer cannot redirect or
 * re-key requests. `include_adult` is accepted only as an exact boolean string.
 */

const BASE = 'https://api.themoviedb.org/3';
const RESERVED_PARAMS = new Set(['api_key', 'access_token']);
const PATH_PATTERN = /^\/[A-Za-z0-9/_-]+$/;

type TmdbAuth = { kind: 'key'; value: string } | { kind: 'token'; value: string };
type AuthSource = 'keychain' | 'builtin';

export interface TmdbStatus {
  configured: boolean;
  source: 'keychain' | 'builtin' | 'none';
}

export function validPath(path: unknown): path is string {
  return typeof path === 'string' && PATH_PATTERN.test(path) && !path.includes('..');
}

function looksLikeReadToken(value: string): boolean {
  return value.startsWith('eyJ') && value.split('.').length === 3;
}

/** Pasted credentials often arrive with quotes or a `Bearer ` prefix. */
function cleanCredential(value: string): string {
  const trimmed = value
    .trim()
    .replace(/^["']+|["']+$/g, '')
    .trim();
  return trimmed.startsWith('Bearer ') ? trimmed.slice('Bearer '.length).trim() : trimmed;
}

function authFromCredential(value: string): TmdbAuth {
  const cleaned = cleanCredential(value);
  return looksLikeReadToken(cleaned)
    ? { kind: 'token', value: cleaned }
    : { kind: 'key', value: cleaned };
}

function builtinAuth(): TmdbAuth | null {
  if (builtinReadToken) return { kind: 'token', value: builtinReadToken };
  if (builtinApiKey) return { kind: 'key', value: builtinApiKey };
  return null;
}

/** A stored credential always wins so the user can override the build key. */
function resolveAuth(): { auth: TmdbAuth; source: AuthSource } {
  try {
    const stored = readSecret('TmdbApiKey');
    if (stored && cleanCredential(stored)) {
      return { auth: authFromCredential(stored), source: 'keychain' };
    }
  } catch {
    // A broken keychain must not brick a build that ships a credential.
  }
  const builtin = builtinAuth();
  if (builtin) return { auth: builtin, source: 'builtin' };
  throw errors.missingKey();
}

function mapStatus(status: number, retryAfter?: number): CmdError {
  if (status === 401 || status === 403) return errors.invalidKey();
  if (status === 404) return errors.notFound();
  if (status === 429) return errors.rateLimited(retryAfter ?? 30);
  if (status >= 500 && status <= 599) return errors.upstream();
  return errors.server();
}

function retryAfter(response: Response): number | undefined {
  const header = response.headers.get('retry-after');
  if (!header) return undefined;
  const seconds = Number(header.trim());
  return Number.isFinite(seconds) && seconds >= 0 && seconds <= 300 ? seconds : undefined;
}

function isRetryable(status: number): boolean {
  return (status >= 500 && status <= 599) || status === 429;
}

function requestUrl(path: string, params: Record<string, string> | undefined, auth: TmdbAuth): URL {
  const url = new URL(`${BASE}${path}`);
  let includeAdult = 'false';
  for (const [name, value] of Object.entries(params ?? {})) {
    if (name === 'include_adult') {
      includeAdult = value === 'true' ? 'true' : 'false';
      continue;
    }
    if (RESERVED_PARAMS.has(name)) continue;
    url.searchParams.append(name, value);
  }
  url.searchParams.append('include_adult', includeAdult);
  if (auth.kind === 'key') url.searchParams.append('api_key', auth.value);
  return url;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function jitter(attempt: number): number {
  return 150 * attempt + Math.floor(Math.random() * 120);
}

async function fetchJson(
  auth: TmdbAuth,
  path: string,
  params: Record<string, string> | undefined,
): Promise<unknown> {
  let lastError: CmdError | null = null;

  for (let attempt = 0; attempt <= 2; attempt += 1) {
    if (attempt > 0) await sleep(jitter(attempt));

    const url = requestUrl(path, params, auth);
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (auth.kind === 'token') headers.Authorization = `Bearer ${auth.value}`;

    let response: Response;
    try {
      response = await fetch(url, { headers });
    } catch {
      lastError = errors.network('Could not reach TMDB');
      continue;
    }

    if (response.ok) {
      try {
        return (await response.json()) as unknown;
      } catch {
        throw errors.server('TMDB returned invalid JSON');
      }
    }

    const failure = mapStatus(response.status, retryAfter(response));
    if (response.status === 429) throw failure;
    if (isRetryable(response.status) && attempt < 2) {
      lastError = failure;
      continue;
    }
    throw failure;
  }

  throw lastError ?? errors.network('Could not reach TMDB');
}

export async function tmdbGet(path: unknown, params: unknown): Promise<unknown> {
  if (!validPath(path)) throw errors.invalidInput('Invalid TMDB path');

  const query = isParams(params) ? params : undefined;
  const { auth, source } = resolveAuth();
  try {
    return await fetchJson(auth, path, query);
  } catch (error) {
    // A stale stored key must not brick a build that ships a working one.
    if (source === 'keychain' && error instanceof CmdError && error.code === 'invalid_key') {
      const builtin = builtinAuth();
      if (builtin) return fetchJson(builtin, path, query);
    }
    throw error;
  }
}

function isParams(value: unknown): value is Record<string, string> {
  if (typeof value !== 'object' || value === null) return false;
  return Object.values(value).every((entry) => typeof entry === 'string');
}

export function tmdbStatus(): TmdbStatus {
  let hasStored = false;
  try {
    hasStored = Boolean(readSecret('TmdbApiKey')?.trim());
  } catch {
    hasStored = false;
  }
  if (hasStored) return { configured: true, source: 'keychain' };
  if (builtinAuth()) return { configured: true, source: 'builtin' };
  return { configured: false, source: 'none' };
}

/** Checks a credential the user just typed, before it is stored. */
export async function tmdbCheck(credential: unknown): Promise<boolean> {
  if (typeof credential !== 'string') throw errors.invalidInput('Invalid credential');
  const trimmed = credential.trim();
  if (trimmed.length < 16) return false;

  const auth = authFromCredential(trimmed);
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (auth.kind === 'token') headers.Authorization = `Bearer ${auth.value}`;

  try {
    const response = await fetch(requestUrl('/configuration', undefined, auth), { headers });
    return response.ok;
  } catch {
    log.debug('TMDB credential check could not reach TMDB');
    throw errors.network('Could not reach TMDB');
  }
}
