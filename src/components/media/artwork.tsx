import { useState, type ReactNode } from 'react';
import { artworkSrcSet, artworkUrl, type TmdbImageSize } from '@/lib/api/tmdb/images';
import { cn } from '@/lib/utils/cn';

export interface ArtworkProps {
  path: string | null | undefined;
  alt: string;
  /** Base size used for the `src` attribute. */
  size: TmdbImageSize;
  /** Extra widths for a responsive `srcSet`. */
  srcSizes?: TmdbImageSize[];
  /** Value for the `sizes` attribute; only used with `srcSizes`. */
  sizes?: string;
  className?: string;
  /** Above-the-fold artwork should load eagerly. */
  priority?: boolean;
  /** Rendered when the path is missing or the image fails to load. */
  fallback?: ReactNode;
}

/**
 * TMDB artwork with a local fallback. Never requests a URL that is not on the
 * image CDN: `imageUrl` rejects null, empty and protocol-relative paths.
 */
export function Artwork({
  path,
  alt,
  size,
  srcSizes,
  sizes,
  className,
  priority = false,
  fallback = null,
}: ArtworkProps): React.JSX.Element {
  const [failedPath, setFailedPath] = useState<string | null>(null);
  const [loadedPath, setLoadedPath] = useState<string | null>(null);
  const src = artworkUrl(path, size);
  const failed = failedPath !== null && failedPath === path;

  if (!src || failed) return <>{fallback}</>;

  const srcSet = artworkSrcSet(path, srcSizes ?? [size]);
  const loaded = loadedPath === path;

  return (
    <img
      src={src}
      {...(srcSet ? { srcSet } : {})}
      {...(sizes ? { sizes } : {})}
      alt={alt}
      loading={priority ? 'eager' : 'lazy'}
      decoding="async"
      fetchPriority={priority ? 'high' : 'auto'}
      className={cn(
        'h-full w-full object-cover transition-opacity duration-[var(--dur-slow)]',
        loaded ? 'opacity-100' : 'opacity-0',
        className,
      )}
      onLoad={() => setLoadedPath(path ?? null)}
      onError={() => setFailedPath(path ?? null)}
    />
  );
}
