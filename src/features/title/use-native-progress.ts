import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { qk } from '@/lib/api/query-keys';
import { usePlatform } from '@/lib/platform/provider';
import { useProfile } from '@/lib/profile/provider';
import type { MediaType } from '@/lib/types';

/**
 * Persists native-player progress. The progress list that feeds the library
 * rail is only invalidated by the final report (the player closing or the
 * episode changing), so a long film does not refetch the whole list and
 * re-render the open player every half minute.
 */
export function useNativeProgress(input: {
  enabled: boolean;
  mediaType: MediaType;
  tmdbId: number;
  season: number;
  episode: number;
}): (positionSeconds: number, durationSeconds: number, final?: boolean) => void {
  const platform = usePlatform();
  const { activeProfile } = useProfile();
  const queryClient = useQueryClient();
  const { enabled, mediaType, tmdbId, season, episode } = input;

  return useCallback(
    (positionSeconds: number, durationSeconds: number, final = false): void => {
      if (activeProfile === null || durationSeconds <= 0) return;
      // A final report belongs to the player that is closing, even if the
      // surrounding dialog has already marked the session as no longer
      // playing. Periodic reports still require a live stream.
      if (!enabled && !final) return;
      const duration = Math.floor(durationSeconds);
      if (duration <= 0) return;

      void platform.db.progress
        .upsert({
          profileId: activeProfile.id,
          mediaType,
          tmdbId,
          season,
          episode,
          positionSeconds: Math.max(0, Math.min(Math.floor(positionSeconds), duration)),
          durationSeconds: duration,
        })
        .then(() => {
          if (!final) return;
          void queryClient.invalidateQueries({ queryKey: qk.progress(activeProfile.id) });
        })
        .catch(() => undefined);
    },
    [activeProfile, enabled, episode, mediaType, platform, queryClient, season, tmdbId],
  );
}
