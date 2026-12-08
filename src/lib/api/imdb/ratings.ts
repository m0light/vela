import type { ImdbRatingRequest, ImdbRatingValue, ImdbRatingsMap } from './types';
import { imdbKey } from './types';

type RatingsAdapter = (items: ImdbRatingRequest[]) => Promise<ImdbRatingsMap>;

let adapter: RatingsAdapter | null = null;

/** The platform wires the privileged adapter in once; browser preview stays empty. */
export function configureImdbRatings(next: RatingsAdapter | null): void {
  adapter = next;
  memoryCache.clear();
}

const BATCH_SIZE = 100;
const MEMORY_TTL_MS = 6 * 60 * 60_000;

const memoryCache = new Map<string, { value: ImdbRatingValue | null; expiresAt: number }>();

interface PendingRequest {
  target: ImdbRatingRequest;
  resolve: (value: ImdbRatingValue | null) => void;
  reject: (error: unknown) => void;
}

const pending = new Map<string, PendingRequest[]>();
let timer: ReturnType<typeof setTimeout> | null = null;
let flushing = false;

export async function fetchImdbRatings(items: ImdbRatingRequest[]): Promise<ImdbRatingsMap> {
  if (!adapter || items.length === 0) return {};

  const unique = new Map<string, ImdbRatingRequest>();
  for (const item of items) unique.set(imdbKey(item.mediaType, item.tmdbId), item);
  const values = [...unique.values()];
  const result: ImdbRatingsMap = {};

  for (let offset = 0; offset < values.length; offset += BATCH_SIZE) {
    const chunk = values.slice(offset, offset + BATCH_SIZE);
    const ratings = await adapter(chunk);
    Object.assign(result, ratings);
  }

  return result;
}

function schedule(): void {
  if (timer || flushing) return;
  timer = setTimeout(() => {
    timer = null;
    void flush();
  }, 80);
}

async function flush(): Promise<void> {
  if (flushing || pending.size === 0) return;
  flushing = true;
  const batch = [...pending.entries()];
  pending.clear();

  try {
    const ratings = await fetchImdbRatings(batch.map(([, entries]) => entries[0]!.target));
    for (const [key, entries] of batch) {
      const value = ratings[key] ?? null;
      memoryCache.set(key, { value, expiresAt: Date.now() + MEMORY_TTL_MS });
      for (const entry of entries) entry.resolve(value);
    }
  } catch (error) {
    for (const [, entries] of batch) {
      for (const entry of entries) entry.reject(error);
    }
  } finally {
    flushing = false;
    if (pending.size > 0) schedule();
  }
}

/**
 * Card-level requests coalesce into one privileged call, so a grid of 20 cards
 * still costs one IPC round-trip instead of 20.
 */
export function requestImdbRating(target: ImdbRatingRequest): Promise<ImdbRatingValue | null> {
  const key = imdbKey(target.mediaType, target.tmdbId);
  const cached = memoryCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return Promise.resolve(cached.value);

  return new Promise((resolve, reject) => {
    const entries = pending.get(key) ?? [];
    entries.push({ target, resolve, reject });
    pending.set(key, entries);
    schedule();
  });
}

/** Merge ratings into summaries so cards never need a hook per item. */
export function applyImdbRatings<T extends { mediaType: 'movie' | 'tv'; id: number }>(
  items: T[],
  ratings: ImdbRatingsMap,
): T[] {
  return items.map((item) => {
    const rating = ratings[imdbKey(item.mediaType, item.id)];
    if (!rating) return item;
    return { ...item, imdbRating: rating.rating, imdbVoteCount: rating.votes };
  });
}
