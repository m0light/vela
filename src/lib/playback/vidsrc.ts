import { VIDSRC_SERVERS } from './provider-declarations';
import type { NativeStream, NativeStreamRequest } from './types';
import { fetchVidoraStream, parseVidoraStream } from './vidora';

export { VIDSRC_SERVERS };

/**
 * vidsrc.pm hands the actual playback to its VidPrime player
 * (`vidprime.top`), which exposes a small JSON API used by its own web app.
 * The API is keyed by TMDB id, needs a fixed public player key, and only
 * answers a browser-like `Origin`/`Referer`. The rule is declared in
 * `provider-declarations.ts`; the Electron shell injects those headers and
 * relaxes the CDN's CORS response while a native stream is open.
 *
 * The list mirrors VidPrime's own server menu. Prime is HEVC DASH; the native
 * player handles it with dash.js. Nova, Atlas and Lyra were returning 502
 * during the latest check, but they are mapped so they can recover without a
 * code change.
 */
const API_ORIGIN = 'https://vidprime.top';
const API_PATH = '/api/vidora';
const PLAYER_KEY = 'f3b72e73c80c9a996574379798703796a1936efa3516a7105cb0e43048b46b5a';

/** The verified HLS lanes are tried first when the user leaves the lane on auto. */
const VERIFIED_LANES = ['h5kq', 'x9pv', 'w7dn', 'vjej'] as const;

/**
 * VidPrime keeps adding mirrors, and a title can exist on a lane this list has
 * not verified yet. Try the verified ones first, then the rest of the server
 * menu, so auto cannot fail while a later selectable server would have worked.
 */
const AUTO_LANES: readonly string[] = [
  ...VERIFIED_LANES,
  ...VIDSRC_SERVERS.map((server) => server.id).filter(
    (id) => !(VERIFIED_LANES as readonly string[]).includes(id),
  ),
];

export class VidsrcResolveError extends Error {
  constructor(message = 'No playable source was found for this title') {
    super(message);
    this.name = 'VidsrcResolveError';
  }
}

/** Kept as a named export for the provider-specific tests. */
export const parseVidsrcStream = parseVidoraStream;

function sourceUrl(request: NativeStreamRequest, lane: string): string {
  const path =
    request.mediaType === 'tv'
      ? `/v1/tv/${request.tmdbId}/${request.season ?? 1}/${request.episode ?? 1}`
      : `/v1/movie/${request.tmdbId}`;
  return `${API_ORIGIN}${API_PATH}${path}?source=${encodeURIComponent(lane)}`;
}

/**
 * Resolves a vidsrc.pm stream for a movie or episode.
 *
 * The API itself already identifies the title by TMDB id, so unlike Vidy this
 * resolver does not need titles or year. A forced lane is validated up front;
 * otherwise the known-good HLS lanes are tried in order.
 */
export async function resolveVidsrcStream(
  request: NativeStreamRequest,
  fetchImpl: typeof fetch = fetch,
): Promise<NativeStream> {
  if (!Number.isInteger(request.tmdbId) || request.tmdbId <= 0) {
    throw new VidsrcResolveError('A valid TMDB id is required');
  }
  if (request.mediaType === 'tv') {
    if (!Number.isInteger(request.season) || (request.season ?? 0) <= 0) {
      throw new VidsrcResolveError('A valid season is required');
    }
    if (!Number.isInteger(request.episode) || (request.episode ?? 0) <= 0) {
      throw new VidsrcResolveError('A valid episode is required');
    }
  }

  const requested = request.lane?.trim().toLowerCase() ?? '';
  const forcedLane = requested && requested !== 'auto' ? requested : null;
  if (forcedLane && !VIDSRC_SERVERS.some((server) => server.id === forcedLane)) {
    throw new VidsrcResolveError('That vidsrc server is not available');
  }
  const lanes = forcedLane ? [forcedLane] : AUTO_LANES;

  for (const lane of lanes) {
    const stream = await fetchVidoraStream({
      url: sourceUrl(request, lane),
      playerKey: PLAYER_KEY,
      lane,
      fetchImpl,
      signal: request.signal,
    });
    if (stream) return stream;
  }

  throw new VidsrcResolveError();
}
