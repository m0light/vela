import { readCached, writeCached } from '@/lib/api/tmdb/cache';
import { tmdbGet, type TmdbRequestOptions } from '@/lib/api/tmdb/client';
import type { TmdbMediaItem, TmdbPaged } from '@/lib/api/tmdb/types';
import { fuzzyScore } from '@/lib/utils/fuzzy';
import { animeDisplayTitle } from './mappers';
import type { AnimeSummary, AnimeTmdbMatch } from './types';

const MATCH_CACHE_PREFIX = 'anilist:match:';
const POSITIVE_TTL_MS = 30 * 24 * 60 * 60_000;
const NEGATIVE_TTL_MS = 24 * 60 * 60_000;
/** Title + year + type score below this is too weak to link a title. */
const MIN_MATCH_SCORE = 55;

interface Candidate {
  mediaType: 'movie' | 'tv';
  item: TmdbMediaItem;
}

let bundledMapPromise: Promise<Map<number, AnimeTmdbMatch>> | null = null;

function loadBundledMap(): Promise<Map<number, AnimeTmdbMatch>> {
  bundledMapPromise ??= import('@/data/anime-tmdb-map.json')
    .then((module) => {
      const raw = module.default as unknown as Record<string, ['movie' | 'tv', number]>;
      const map = new Map<number, AnimeTmdbMatch>();
      for (const [id, value] of Object.entries(raw)) {
        const anilistId = Number(id);
        const [mediaType, tmdbId] = value;
        if (
          Number.isInteger(anilistId) &&
          (mediaType === 'movie' || mediaType === 'tv') &&
          typeof tmdbId === 'number'
        ) {
          map.set(anilistId, { mediaType, tmdbId });
        }
      }
      return map;
    })
    .catch(() => new Map<number, AnimeTmdbMatch>());
  return bundledMapPromise;
}

export async function getBundledAnimeMatch(anilistId: number): Promise<AnimeTmdbMatch | null> {
  return (await loadBundledMap()).get(anilistId) ?? null;
}

function yearFrom(item: TmdbMediaItem): number | null {
  const date = item.first_air_date ?? item.release_date;
  const year = date?.slice(0, 4);
  return year && /^\d{4}$/.test(year) ? Number(year) : null;
}

/** TMDB search candidates are noisy; only Japanese animation with a close title scores. */
function bestCandidate(anime: AnimeSummary, candidates: Candidate[]): AnimeTmdbMatch | null {
  const query = animeDisplayTitle(anime);
  const expectedType = anime.format === 'MOVIE' ? 'movie' : 'tv';
  let best: { score: number; popularity: number; match: AnimeTmdbMatch } | null = null;

  for (const candidate of candidates) {
    const item = candidate.item;
    if (typeof item.id !== 'number' || item.id <= 0) continue;
    if (item.original_language !== 'ja') continue;
    if (!item.genre_ids?.includes(16)) continue;

    const title = item.name ?? item.title ?? '';
    const originalTitle = item.original_name ?? item.original_title ?? '';
    const titleScore = Math.max(fuzzyScore(query, title), fuzzyScore(query, originalTitle));
    if (titleScore === 0) continue;

    const year = yearFrom(item);
    // A same-name animation from another decade is a different title. Reject it
    // before the title score can outvote the date; the bonus only ranks the
    // candidates that pass this filter.
    if (anime.seasonYear !== null && year !== null && Math.abs(year - anime.seasonYear) > 1) {
      continue;
    }
    const yearBonus =
      anime.seasonYear === null || year === null ? 0 : year === anime.seasonYear ? 2 : 1;
    const typeBonus = candidate.mediaType === expectedType ? 5 : 0;
    const score = titleScore + yearBonus + typeBonus;
    if (score < MIN_MATCH_SCORE) continue;

    const popularity = item.popularity ?? 0;
    if (!best || score > best.score || (score === best.score && popularity > best.popularity)) {
      best = {
        score,
        popularity,
        match: { mediaType: candidate.mediaType, tmdbId: item.id },
      };
    }
  }

  return best?.match ?? null;
}

/**
 * Bundled map first; a cached TMDB search only for ids the map does not know.
 * A missing key or a failed search yields null and never a guessed id.
 */
export async function resolveAnimeMatch(
  anime: AnimeSummary,
  options: { allowSearch: boolean; signal?: AbortSignal | undefined },
): Promise<AnimeTmdbMatch | null> {
  const bundled = await getBundledAnimeMatch(anime.id);
  if (bundled) return bundled;
  if (!options.allowSearch) return null;

  const cacheKey = `${MATCH_CACHE_PREFIX}${anime.id}`;
  const cached = await readCached<AnimeTmdbMatch | { miss: true }>(cacheKey);
  if (cached !== null) return 'miss' in cached ? null : cached;

  const query = animeDisplayTitle(anime);
  const requestOptions: TmdbRequestOptions = options.signal ? { signal: options.signal } : {};

  try {
    const [tv, movie] = await Promise.all([
      tmdbGet<TmdbPaged<TmdbMediaItem>>(
        '/search/tv',
        { query, include_adult: 'false' },
        requestOptions,
      ),
      tmdbGet<TmdbPaged<TmdbMediaItem>>(
        '/search/movie',
        { query, include_adult: 'false' },
        requestOptions,
      ),
    ]);

    const candidates: Candidate[] = [
      ...(tv.results ?? []).map((item) => ({ mediaType: 'tv' as const, item })),
      ...(movie.results ?? []).map((item) => ({ mediaType: 'movie' as const, item })),
    ];
    const match = bestCandidate(anime, candidates);
    await writeCached(cacheKey, match ?? { miss: true }, match ? POSITIVE_TTL_MS : NEGATIVE_TTL_MS);
    return match;
  } catch {
    return null;
  }
}
