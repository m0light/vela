import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { measureLadder } from '@/lib/playback/measure';
import { qualityHeightFromSetting } from '@/lib/playback/player-preferences';
import { NATIVE_PROVIDERS, pinnedLanes } from '@/lib/playback/providers';
import { playbackRequestKey } from '@/lib/playback/request';
import {
  PlaybackSession,
  type PlaybackPlanOptions,
  type PlaybackSessionState,
} from '@/lib/playback/session';
import { preferredProvider } from '@/lib/playback/server-labels';
import { usePlatform } from '@/lib/platform/provider';
import { useSettings } from '@/lib/settings/use-settings';
import type { NativePlaybackRequest } from './player-types';

export interface PlaybackSessionView {
  state: PlaybackSessionState;
  reportFatal: () => void;
  clearExclusions: () => void;
}

export interface UsePlaybackSessionInput {
  open: boolean;
  request: NativePlaybackRequest | null;
  /** Bumped to force a new plan for the same request. */
  attempt: number;
}

/**
 * React adapter for `PlaybackSession`. The session owns planning, attempts,
 * measurement and lane memory; this hook only wires the platform and settings
 * and replays when the request, server or retry changes.
 */
export function usePlaybackSession({
  open,
  request,
  attempt,
}: UsePlaybackSessionInput): PlaybackSessionView {
  const platform = usePlatform();
  const { settings } = useSettings();
  const sessionRef = useRef<PlaybackSession | null>(null);

  if (!sessionRef.current) {
    const streams = platform.streams;
    sessionRef.current = new PlaybackSession({
      providers: NATIVE_PROVIDERS,
      setReferer: streams ? (server) => streams.setReferer(server) : undefined,
      // Measurement downloads several megabytes of the winning lane. It only
      // ranks future attempts, so the mobile build leaves it off for v1 and
      // keeps playback off the metered path.
      measure: platform.kind === 'native' ? null : measureLadder,
    });
  }

  const session = sessionRef.current;
  const state = useSyncExternalStore(session.subscribe, session.getSnapshot, session.getSnapshot);

  const options: PlaybackPlanOptions = {
    targetHeight: qualityHeightFromSetting(settings.preferredQuality) ?? 0,
    preferredProvider: preferredProvider(settings.preferredServer),
    lanePreferences: pinnedLanes(settings),
  };

  const optionsRef = useRef(options);
  optionsRef.current = options;
  const optionsKey = `${options.targetHeight}|${options.preferredProvider ?? ''}|${JSON.stringify(
    options.lanePreferences ?? {},
  )}`;

  const requestRef = useRef(request);
  requestRef.current = request;
  const requestKey = request ? playbackRequestKey(request) : '';

  // Warm the HLS bundle while the lane resolver is still on the wire for the
  // renderer-owned player. The native engine does not use hls.js, so mobile
  // skips this chunk entirely.
  const streams = platform.streams;
  const nativePlayer = platform.player;
  useEffect(() => {
    if (!open || !streams || nativePlayer) return;
    void import('hls.js').catch(() => undefined);
  }, [nativePlayer, open, streams]);

  useEffect(() => {
    const current = requestRef.current;
    if (!open || !current) {
      session.cancel();
      return;
    }
    void session.play(current, optionsRef.current);
    return () => session.cancel();
  }, [attempt, open, optionsKey, requestKey, session]);

  const reportFatal = useCallback(() => session.reportFatal(), [session]);
  const clearExclusions = useCallback(() => session.clearExclusions(), [session]);

  return { state, reportFatal, clearExclusions };
}
