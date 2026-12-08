import type { MediaType } from '@/lib/types';

/**
 * Shared vocabulary for every provider that can resolve a stream the native
 * player is able to play.
 *
 * Resolvers only ever return `https:` URLs. Providers may compose those URLs
 * server-side (proxies, signed playlists), but the renderer never receives a
 * `file:`, `data:` or `javascript:` target.
 */
export interface NativeSource {
  quality: string;
  url: string;
}

export interface NativeStream {
  /** Master playlist when available, otherwise the best single variant. */
  url: string;
  sources: NativeSource[];
  thumbnail: string | null;
  /** The provider lane that produced this stream, when known. */
  lane: string | null;
  /**
   * Container hint for URLs that do not end in a media extension (provider
   * proxies) or that are DASH. Falls back to the URL suffix when omitted.
   */
  format?: 'hls' | 'dash' | 'file' | undefined;
}

export interface NativeStreamRequest {
  tmdbId: number;
  mediaType: MediaType;
  season?: number | undefined;
  episode?: number | undefined;
  /** TMDB's localised name for the season, when it names an arc. */
  seasonTitle?: string | null | undefined;
  /** Episode number across the whole show, for catalogs that number absolutely. */
  absoluteEpisode?: number | null | undefined;
  /** Localised title followed by the original title, best candidate first. */
  titles: readonly string[];
  /** Set when TMDB classifies the title as Japanese animation. */
  anime?: boolean | undefined;
  year?: string | number | null | undefined;
  imdbId?: string | null | undefined;
  /** Expected length, used to reject a source that resolves to another title. */
  runtimeMinutes?: number | null | undefined;
  /** Restricts resolution to one provider lane; omit or `auto` for the chain. */
  lane?: string | null | undefined;
  signal?: AbortSignal | undefined;
}

export type NativeServerAudio = 'original' | 'german' | 'french' | 'hindi' | 'spanish';

/** One selectable lane inside a native provider (Vidy server, VidPrime source). */
export interface NativeServer {
  id: string;
  name: string;
  region?: string | undefined;
  audio: NativeServerAudio;
  has4k?: boolean | undefined;
}
