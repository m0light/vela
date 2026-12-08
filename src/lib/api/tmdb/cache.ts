import type { Repository } from '@/lib/db/types';

type CacheAdapter = Repository['metadataCache'];

let adapter: CacheAdapter | null = null;

/** The platform wires its repository in once; tests that never mount a provider stay uncached. */
export function configureMetadataCache(cache: CacheAdapter | null): void {
  adapter = cache;
}

export const DEFAULT_CACHE_TTL_MS = 15 * 60_000;

export function cacheKey(path: string, params: Record<string, string> | undefined): string {
  const sorted = Object.entries(params ?? {}).sort(([a], [b]) => a.localeCompare(b));
  return sorted.length === 0 ? path : `${path}?${new URLSearchParams(sorted).toString()}`;
}

export async function readCached<T>(key: string): Promise<T | null> {
  if (!adapter) return null;
  try {
    const raw = await adapter.get(key);
    return raw === null ? null : (JSON.parse(raw) as T);
  } catch {
    return null;
  }
}

export async function writeCached(
  key: string,
  value: unknown,
  ttlMs: number = DEFAULT_CACHE_TTL_MS,
): Promise<void> {
  if (!adapter) return;
  try {
    await adapter.set(key, JSON.stringify(value), Date.now() + ttlMs);
  } catch {
    // Caching is best-effort; a failed write must never break a request.
  }
}

export async function clearCachedMetadata(): Promise<void> {
  await adapter?.clearAll();
}
