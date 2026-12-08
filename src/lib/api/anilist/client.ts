import { readCached, writeCached } from '@/lib/api/tmdb/cache';
import { AppError } from '@/lib/errors';
import type { AniListRequestOptions } from './types';

const ANILIST_ENDPOINT = 'https://graphql.anilist.co';
const CACHE_PREFIX = 'anilist:';
const DEFAULT_CACHE_TTL_MS = 30 * 60_000;

interface AniListEnvelope<T> {
  data?: T | null;
  errors?: { message?: string }[] | null;
}

function retryAfterSeconds(response: Response): number | undefined {
  const value = response.headers.get('retry-after');
  if (!value) return undefined;
  const seconds = Number(value.trim());
  return Number.isInteger(seconds) && seconds >= 0 && seconds <= 300 ? seconds : undefined;
}

function statusCode(status: number): 'rate_limited' | 'upstream' | 'server' {
  if (status === 429) return 'rate_limited';
  if (status >= 500 && status <= 599) return 'upstream';
  return 'server';
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

/**
 * AniList's public GraphQL endpoint. Queries are POSTed with a stable cache
 * key; the response envelope is validated before any caller sees it.
 */
export async function anilistQuery<T>(
  query: string,
  variables: Record<string, unknown>,
  options: AniListRequestOptions,
): Promise<T> {
  const key = `${CACHE_PREFIX}${options.cacheKey}`;
  const cached = await readCached<T>(key);
  if (cached !== null) return cached;

  if (options.signal?.aborted) throw new AppError('unknown', 'Request cancelled.');

  let response: Response;
  try {
    response = await fetch(ANILIST_ENDPOINT, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ query, variables }),
      ...(options.signal ? { signal: options.signal } : {}),
    });
  } catch (error) {
    if (options.signal?.aborted || isAbort(error)) {
      throw new AppError('unknown', 'Request cancelled.');
    }
    throw new AppError('network', 'Could not reach AniList.');
  }

  if (!response.ok) {
    const code = statusCode(response.status);
    throw new AppError(code, undefined, retryAfterSeconds(response));
  }

  let envelope: AniListEnvelope<T>;
  try {
    envelope = (await response.json()) as AniListEnvelope<T>;
  } catch {
    throw new AppError('server', 'AniList returned invalid JSON.');
  }

  if (envelope.errors && envelope.errors.length > 0) {
    throw new AppError('server', 'AniList rejected the query.');
  }
  if (envelope.data === undefined || envelope.data === null) {
    throw new AppError('server', 'AniList returned no data.');
  }

  await writeCached(key, envelope.data, options.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS);
  return envelope.data;
}
