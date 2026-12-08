import type { CachedSubtitleTrack, CachedSubtitleTrackInput } from '@/lib/db/types';
import { normalizeSubtitleLanguage } from '@/lib/subtitles';
import type {
  OnlineSubtitleTrack as OnlineSubtitleCandidate,
  SubtitleCue,
  SubtitleProviderId,
} from '@/lib/subtitles';
import type {
  InVideoSubtitleTrack,
  OnlineSubtitleTrack,
  SubtitleSearchStatus,
  SubtitleTrack,
} from './types';

/**
 * Wyzie download links carry a short-lived token in the query string, so the
 * full URL is not a stable identity. The host and path are; the fresh URL
 * stays on the track for downloading.
 */
function wyzieTrackId(url: string): string {
  try {
    const parsed = new URL(url);
    return `wyzie:${parsed.hostname}${parsed.pathname}`;
  } catch {
    return `wyzie:${url}`;
  }
}

export function toOnlineTrack(track: OnlineSubtitleCandidate): OnlineSubtitleTrack {
  const language = normalizeSubtitleLanguage(track.language) || track.language;
  if (track.provider === 'opensubtitles') {
    return {
      ...track,
      id: `opensubtitles:${track.fileId}`,
      source: 'opensubtitles',
      language,
    };
  }
  return {
    ...track,
    id: wyzieTrackId(track.url),
    source: 'wyzie',
    language,
  };
}

/** Rebuilds the picker row from a cached file, without another provider call. */
export function fromCachedTrack(cached: CachedSubtitleTrack): OnlineSubtitleTrack | null {
  const base = {
    id: cached.trackId,
    language: cached.language,
    label: cached.label,
    release: cached.release,
    hearingImpaired: cached.hearingImpaired,
    downloadCount: cached.downloadCount,
    format: cached.format,
  };
  if (cached.provider === 'opensubtitles') {
    const fileId = Number(cached.sourceId);
    if (!Number.isInteger(fileId) || fileId <= 0) return null;
    return { ...base, provider: 'opensubtitles', source: 'opensubtitles', fileId };
  }
  return { ...base, provider: 'wyzie', source: 'wyzie', url: cached.sourceId };
}

export function toCachedTrackInput(
  track: OnlineSubtitleTrack,
  cues: SubtitleCue[],
): CachedSubtitleTrackInput {
  return {
    trackId: track.id,
    provider: track.provider,
    sourceId: track.provider === 'opensubtitles' ? String(track.fileId) : track.url,
    language: track.language,
    label: track.label,
    release: track.release,
    hearingImpaired: track.hearingImpaired,
    downloadCount: track.downloadCount,
    format: track.format,
    cues,
  };
}

/**
 * Forced tracks are signs-only. They are useful when chosen explicitly, but
 * they must never win the automatic pick over a full-dialogue track.
 */
function firstForLanguage<T extends { language: string; forced?: boolean }>(
  tracks: readonly T[],
  language: string,
): T | undefined {
  return tracks.find((track) => track.language === language && track.forced !== true);
}

export interface AutoSubtitleInput {
  embedded: readonly InVideoSubtitleTrack[];
  online: readonly OnlineSubtitleTrack[];
  status: SubtitleSearchStatus;
  /** Providers that already failed an automatic download for this media. */
  blockedProviders: readonly SubtitleProviderId[];
  /** Individual files that failed, so the next Arabic result can be tried. */
  excludedTrackIds?: readonly string[];
  /** Files already on disk can still be used when their provider is blocked. */
  cachedTrackIds?: readonly string[];
  /** After a short grace period, stop waiting for a slow online search. */
  graceExpired?: boolean;
}

/**
 * Arabic first, English second. Embedded Arabic wins immediately; if it is
 * absent we wait for the Arabic online search before falling back to English,
 * so a slower Arabic result is never pre-empted by English embedded subtitles.
 * When the online search is unavailable or failed, English embedded subtitles
 * are selected without waiting. A provider that failed a download is skipped so
 * the other online provider can still supply the Arabic track.
 */
export function chooseAutoSubtitleTrack(input: AutoSubtitleInput): SubtitleTrack | null {
  const excluded = input.excludedTrackIds ?? [];
  const cached = input.cachedTrackIds ?? [];
  // A rejected track must stay rejected even when it is cached or its provider
  // is blocked; otherwise "try the next one" would select it again.
  const embedded = input.embedded.filter((track) => !excluded.includes(track.id));
  const online = input.online.filter(
    (track) =>
      !excluded.includes(track.id) &&
      (cached.includes(track.id) || !input.blockedProviders.includes(track.provider)),
  );

  const arabicEmbedded = firstForLanguage(embedded, 'ar');
  if (arabicEmbedded) return arabicEmbedded;

  const arabicOnline = firstForLanguage(online, 'ar');
  if (arabicOnline) return arabicOnline;

  if (!input.graceExpired && (input.status === 'idle' || input.status === 'loading')) {
    return null;
  }

  const englishEmbedded = firstForLanguage(embedded, 'en');
  if (englishEmbedded) return englishEmbedded;

  const englishOnline = firstForLanguage(online, 'en');
  if (englishOnline) return englishOnline;

  return null;
}
