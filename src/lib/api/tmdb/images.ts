export type TmdbImageSize =
  'w92' | 'w185' | 'w300' | 'w342' | 'w500' | 'w780' | 'w1280' | 'original';

const BASE = 'https://image.tmdb.org/t/p/';

/** Numeric width used by the `srcset` width descriptor. */
const SIZE_WIDTHS: Record<TmdbImageSize, number> = {
  w92: 92,
  w185: 185,
  w300: 300,
  w342: 342,
  w500: 500,
  w780: 780,
  w1280: 1280,
  // TMDB does not publish the original's width; 2000w is a safe upper bound
  // that still lets the browser pick it on large/high-DPR displays.
  original: 2000,
};

/** Null or malformed paths render the local placeholder, never ".../null". */
export function imageUrl(path: string | null | undefined, size: TmdbImageSize): string | null {
  if (!path || !path.startsWith('/') || path.startsWith('//')) return null;
  return `${BASE}${size}${path}`;
}

/**
 * Builds a valid width-descriptor `srcset`. Older builds emitted `w342` as the
 * descriptor, which Chrome rejects, so every candidate was silently dropped.
 */
export function imageSrcSet(
  path: string | null | undefined,
  sizes: TmdbImageSize[],
): string | null {
  const seen = new Set<number>();
  const candidates = sizes
    .map((size) => {
      const url = imageUrl(path, size);
      const width = SIZE_WIDTHS[size];
      if (!url || seen.has(width)) return null;
      seen.add(width);
      return `${url} ${width}w`;
    })
    .filter((value): value is string => value !== null);
  return candidates.length ? candidates.join(', ') : null;
}

const ANILIST_IMAGE_PREFIX = 'https://s4.anilist.co/';

/** AniList covers are absolute URLs on a single CDN; everything else stays on TMDB. */
function isAniListArtwork(path: string | null | undefined): path is string {
  return typeof path === 'string' && path.startsWith(ANILIST_IMAGE_PREFIX);
}

/**
 * Resolves a TMDB path or an allowlisted AniList cover. Any other absolute URL
 * is rejected, so card data can never turn into an arbitrary image request.
 */
export function artworkUrl(path: string | null | undefined, size: TmdbImageSize): string | null {
  if (isAniListArtwork(path)) return path;
  return imageUrl(path, size);
}

/** AniList covers have no width variants; only TMDB paths get a srcset. */
export function artworkSrcSet(
  path: string | null | undefined,
  sizes: TmdbImageSize[],
): string | null {
  if (isAniListArtwork(path)) return null;
  return imageSrcSet(path, sizes);
}

export const imageSizes = {
  poster: { small: 'w342', large: 'w500' },
  backdrop: { small: 'w780', large: 'w1280' },
  cast: 'w185',
  provider: 'w92',
  still: 'w300',
} as const;
