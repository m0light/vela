/**
 * Builds embed player URLs for the third-party streaming servers Vela supports.
 *
 * The providers themselves are declared in `provider-declarations.ts`; this
 * module only knows the shared `/movie/{id}` and `/tv/{id}/{season}/{episode}`
 * URL shape. Keeping the URL builder here means the same declaration also
 * drives the native registry, the lane menu, the settings slots and the shell
 * host policy.
 */
import {
  DEFAULT_EMBED_HOST,
  knownEmbedHost,
  providerById,
  type ProviderRouteEmbed,
  type ProviderSearchEmbed,
} from '@/lib/playback/provider-declarations';

export {
  DEFAULT_EMBED_HOST,
  LICENSED_EMBED_HOSTS,
  NATIVE_EMBED_HOSTS,
  knownEmbedHost,
  normalizeEmbedHost,
  supportsNativePlayback,
} from '@/lib/playback/provider-declarations';

export type EmbedMediaType = 'movie' | 'tv';

export interface VidlinkEmbedOptions {
  tmdbId: number;
  /** Defaults to `tv` when a season is supplied, otherwise `movie`. */
  mediaType?: EmbedMediaType;
  season?: number | undefined;
  episode?: number | undefined;
  autoplay?: boolean;
  startAtSeconds?: number | undefined;
  /** Title used by native-only servers' catalog-search fallback page. */
  query?: string | undefined;
  /** Licensed embed server id. Defaults to vidy.st. */
  host?: string;
}

interface EmbedTarget {
  tmdbId: number;
  mediaType: EmbedMediaType;
  season: number;
  episode: number;
  autoplay: boolean;
  startAtSeconds: number;
  query?: string;
}

function route(target: EmbedTarget): string {
  return target.mediaType === 'tv'
    ? `/tv/${target.tmdbId}/${target.season}/${target.episode}`
    : `/movie/${target.tmdbId}`;
}

function routeUrl(embed: ProviderRouteEmbed, target: EmbedTarget): string {
  const path = `${embed.pathPrefix ?? ''}${route(target)}`;
  if (!embed.autoplayParam) return `https://${embed.host}${path}`;

  const params = new URLSearchParams({ autoplay: String(target.autoplay) });
  if (embed.resumeParam && target.startAtSeconds > 0) {
    params.set(embed.resumeParam, String(target.startAtSeconds));
  }
  return `https://${embed.host}${path}?${params.toString()}`;
}

function searchUrl(embed: ProviderSearchEmbed, query: string | undefined): string {
  const trimmed = query?.trim();
  if (!trimmed) return `https://${embed.host}/`;

  const path = embed.searchPath ?? '/';
  const param = embed.searchParam ?? 'q';
  return `https://${embed.host}${path}?${param}=${encodeURIComponent(trimmed)}`;
}

function seconds(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

export function vidlinkEmbedUrl({
  tmdbId,
  mediaType,
  season,
  episode,
  autoplay = true,
  startAtSeconds,
  query,
  host = DEFAULT_EMBED_HOST,
}: VidlinkEmbedOptions): string | null {
  if (!Number.isInteger(tmdbId) || tmdbId <= 0) return null;

  const isTv = mediaType === 'tv' || (mediaType === undefined && typeof season === 'number');
  const target: EmbedTarget = {
    tmdbId,
    mediaType: isTv ? 'tv' : 'movie',
    season: isTv ? (season ?? 1) : 0,
    episode: isTv ? (episode ?? 1) : 0,
    autoplay,
    startAtSeconds: seconds(startAtSeconds),
    ...(query?.trim() ? { query } : {}),
  };

  const known = knownEmbedHost(host);
  if (!known) return null;
  const provider = providerById(known);
  if (!provider) return null;

  return provider.embed.kind === 'search'
    ? searchUrl(provider.embed, target.query)
    : routeUrl(provider.embed, target);
}
