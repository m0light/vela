import { AppError, type AppErrorCode } from '@/lib/errors';
import { isElectron } from '@/lib/platform';
import { cacheKey, readCached, writeCached } from './cache';
import {
  authFromCredential,
  builtinTmdbAuth,
  isValidTmdbCredential,
  parseRetryAfter,
  tmdbErrorCode,
  type TmdbAuth,
} from './credentials';

/** Only relative TMDB paths are accepted; the proxy owns the base URL and key. */
const PATH_PATTERN = /^\/[A-Za-z0-9/_-]+$/;
const BASE = 'https://api.themoviedb.org/3';
const RESERVED_PARAMS = new Set(['api_key', 'access_token']);

export interface TmdbRequestOptions {
  /** React Query's cancellation signal; only the browser transport can abort a fetch. */
  signal?: AbortSignal;
  /** Set to 0 to bypass the metadata cache (search and other fast-moving data). */
  cacheTtlMs?: number;
}

function buildQuery(params: Record<string, string> | undefined): URLSearchParams {
  const query = new URLSearchParams();
  let includeAdult = 'false';
  for (const [name, value] of Object.entries(params ?? {})) {
    if (name === 'include_adult') {
      // Search is opt-in; every other value is normalized back to false.
      includeAdult = value === 'true' ? 'true' : 'false';
      continue;
    }
    // Callers can never override the credential.
    if (RESERVED_PARAMS.has(name)) continue;
    query.append(name, value);
  }
  query.append('include_adult', includeAdult);
  return query;
}

function applyAuth(query: URLSearchParams, headers: Headers, auth: TmdbAuth): void {
  if (auth.kind === 'token') headers.set('Authorization', `Bearer ${auth.token}`);
  else query.append('api_key', auth.apiKey);
}

/**
 * The browser preview has no privileged proxy, so it talks to TMDB directly.
 * The build-time credential is inlined by Vite (see `.env.example`); TMDB sends
 * CORS headers for the v3 API. Nothing is written to logs.
 */
async function webTmdbGet<T>(
  path: string,
  params?: Record<string, string>,
  options: TmdbRequestOptions = {},
): Promise<T> {
  const auth = builtinTmdbAuth();
  if (!auth) {
    throw new AppError('missing_key', 'No TMDB credential is configured for this build.');
  }

  const query = buildQuery(params);
  const headers = new Headers({ Accept: 'application/json' });
  applyAuth(query, headers, auth);

  let response: Response;
  try {
    response = await fetch(`${BASE}${path}?${query.toString()}`, {
      headers,
      ...(options.signal ? { signal: options.signal } : {}),
    });
  } catch (error) {
    if (options.signal?.aborted) throw new AppError('unknown', 'Request cancelled.');
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new AppError('unknown', 'Request cancelled.');
    }
    throw new AppError('network', 'Could not reach TMDB.');
  }

  if (!response.ok) {
    const code: AppErrorCode = tmdbErrorCode(response.status);
    throw new AppError(code, undefined, parseRetryAfter(response.headers.get('retry-after')));
  }

  try {
    return (await response.json()) as T;
  } catch {
    throw new AppError('server', 'TMDB returned invalid JSON.');
  }
}

/**
 * Electron answers through a privileged proxy so the credential stays out of
 * the renderer.
 */
async function proxiedTmdbGet<T>(
  path: string,
  params: Record<string, string> | undefined,
  options: TmdbRequestOptions,
): Promise<T> {
  if (options.signal?.aborted) throw new AppError('unknown', 'Request cancelled.');
  const { electronIpc } = await import('@/lib/platform/electron/ipc');
  return electronIpc<T>('tmdb:get', { path, params: params ?? null });
}

export async function tmdbGet<T>(
  path: string,
  params?: Record<string, string>,
  options: TmdbRequestOptions = {},
): Promise<T> {
  if (!PATH_PATTERN.test(path)) throw new AppError('invalid_input');
  const ttl = options.cacheTtlMs ?? undefined;
  const useCache = ttl !== 0;
  const key = cacheKey(path, params);

  if (useCache) {
    const cached = await readCached<T>(key);
    if (cached !== null) return cached;
  }

  const result = isElectron()
    ? await proxiedTmdbGet<T>(path, params, options)
    : await webTmdbGet<T>(path, params, options);

  if (useCache) {
    if (ttl === undefined) await writeCached(key, result);
    else await writeCached(key, result, ttl);
  }
  return result;
}

/**
 * Validates the credential the user typed, not the build-in key, so a bad
 * paste cannot silently fall back to the bundled credential.
 */
export type TmdbKeyCheck = 'ok' | 'invalid' | 'network';

export async function checkTmdbKey(value: string): Promise<TmdbKeyCheck> {
  const trimmed = value.trim();
  if (!isValidTmdbCredential(trimmed)) return 'invalid';

  if (isElectron()) {
    try {
      const { electronIpc } = await import('@/lib/platform/electron/ipc');
      return (await electronIpc<boolean>('tmdb:check', { credential: trimmed })) ? 'ok' : 'invalid';
    } catch {
      return 'network';
    }
  }

  const query = buildQuery(undefined);
  const headers = new Headers({ Accept: 'application/json' });
  applyAuth(query, headers, authFromCredential(trimmed));
  try {
    const response = await fetch(`${BASE}/configuration?${query.toString()}`, { headers });
    return response.ok ? 'ok' : 'invalid';
  } catch {
    return 'network';
  }
}

export async function validateTmdbKey(value: string): Promise<boolean> {
  return (await checkTmdbKey(value)) === 'ok';
}
