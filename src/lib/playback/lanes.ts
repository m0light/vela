import { ANIME_PROVIDERS } from './provider-declarations';
import { NATIVE_PROVIDERS, type NativeProvider } from './providers';
import type { LaneCandidate } from './selection';
import type { NativeServerAudio } from './types';

/**
 * Flattens the provider registry into the lanes the selector ranks.
 *
 * A provider's "servers" are two different things: mirrors of the same audio
 * (vidy's Miami/Boise/…) and actual audio tracks (megaplay/settlar's sub/dub).
 * The user never sees either name, but the track preference still has to be
 * honoured before quality is compared, because a dub is not an acceptable
 * substitute for a sub.
 */

export type LaneTrack = 'sub' | 'dub';

export interface LanePreferences {
  /** Spoken-language lane the user wants. */
  audio: NativeServerAudio;
  /** Anime audio track; `null` or omitted keeps every track. */
  track?: LaneTrack | null | undefined;
}

/** Lane ids that name an audio track rather than a mirror. */
const TRACK_LANES: ReadonlySet<string> = new Set<LaneTrack>(['sub', 'dub']);

function laneTrack(lane: string): LaneTrack | null {
  return TRACK_LANES.has(lane) ? (lane as LaneTrack) : null;
}

export function buildLaneCandidates(
  preferences: LanePreferences,
  providers: Readonly<Record<string, NativeProvider>> = NATIVE_PROVIDERS,
): LaneCandidate[] {
  const candidates: LaneCandidate[] = [];
  const list = Object.values(providers);

  for (const [providerIndex, provider] of list.entries()) {
    const preferredFor = ANIME_PROVIDERS.includes(provider.id) ? (['anime'] as const) : undefined;

    // A provider without selectable mirrors still has one implicit lane; its
    // resolver ignores `lane`, but the plan must be able to give it a turn.
    if (provider.servers.length === 0) {
      candidates.push({
        key: `${provider.id}:auto`,
        provider: provider.id,
        lane: 'auto',
        label: provider.id,
        audio: preferences.audio,
        priority: providerIndex * 100,
        preferredFor,
      });
      continue;
    }

    for (const [laneIndex, server] of provider.servers.entries()) {
      const track = laneTrack(server.id);
      if (track && preferences.track && track !== preferences.track) continue;

      candidates.push({
        key: `${provider.id}:${server.id}`,
        provider: provider.id,
        lane: server.id,
        label: server.name,
        audio: server.audio,
        has4k: server.has4k,
        // Registry order is the prior: mirrors are listed best-first, and an
        // earlier provider is preferred when nothing has been measured yet.
        priority: providerIndex * 100 + laneIndex,
        preferredFor,
      });
    }
  }

  return candidates;
}
