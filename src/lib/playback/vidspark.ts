import { VIDSPARK_SERVERS } from './provider-declarations';
import type { NativeStream, NativeStreamRequest } from './types';
import { fetchVidoraStream } from './vidora';

export { VIDSPARK_SERVERS };

/**
 * VidSpark serves its own Vidora API at the embed host. Unlike VidPrime there
 * are no user-selectable lanes: the API resolves one source per title.
 *
 * The API, manifests, AES-128 keys and segments only allow `vidspark.to` as
 * the origin/referer, so the Electron shell injects those headers and relaxes
 * the CDN's CORS response while a native stream is open.
 */
const API_ORIGIN = 'https://vidspark.to';
const API_PATH = '/api/vidora';
const PLAYER_KEY = '3a67e8866ae1d2bb9e81fe7f73315a56eb3bdf5e3e755c7554c8be6910aa6b13';

export class VidsparkResolveError extends Error {
  constructor(message = 'No playable source was found for this title') {
    super(message);
    this.name = 'VidsparkResolveError';
  }
}

function sourceUrl(request: NativeStreamRequest): string {
  const path =
    request.mediaType === 'tv'
      ? `/v1/tv/${request.tmdbId}/${request.season ?? 1}/${request.episode ?? 1}`
      : `/v1/movie/${request.tmdbId}`;
  return `${API_ORIGIN}${API_PATH}${path}`;
}

/** Resolves the single VidSpark HLS source for a movie or episode. */
export async function resolveVidsparkStream(
  request: NativeStreamRequest,
  fetchImpl: typeof fetch = fetch,
): Promise<NativeStream> {
  if (!Number.isInteger(request.tmdbId) || request.tmdbId <= 0) {
    throw new VidsparkResolveError('A valid TMDB id is required');
  }
  if (request.mediaType === 'tv') {
    if (!Number.isInteger(request.season) || (request.season ?? 0) <= 0) {
      throw new VidsparkResolveError('A valid season is required');
    }
    if (!Number.isInteger(request.episode) || (request.episode ?? 0) <= 0) {
      throw new VidsparkResolveError('A valid episode is required');
    }
  }

  const stream = await fetchVidoraStream({
    url: sourceUrl(request),
    playerKey: PLAYER_KEY,
    lane: null,
    fetchImpl,
    signal: request.signal,
  });
  if (stream) return stream;

  throw new VidsparkResolveError();
}
