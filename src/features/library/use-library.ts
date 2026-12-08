import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef } from 'react';
import type {
  HistoryRow,
  LibraryItem,
  LibraryStatus,
  LibraryStatusSource,
  ProgressRow,
  RatingRow,
} from '@/lib/db/types';
import { usePlatform } from '@/lib/platform/provider';
import { useProfile } from '@/lib/profile/provider';
import { qk } from '@/lib/api/query-keys';
import type { MediaSummary, MediaType } from '@/lib/types';
import { findSample } from '@/lib/api/offline/catalog';
import { statusAfterPlayback } from '@/lib/library/status';

export interface LibraryState<T> {
  rows: T[];
  isLoading: boolean;
  error: Error | null;
  refetch: () => void;
}

export function useLibrary(): LibraryState<LibraryItem> {
  const platform = usePlatform();
  const { activeProfile } = useProfile();
  const profileId = activeProfile?.id ?? null;
  const query = useQuery({
    queryKey: qk.library(profileId ?? 0),
    queryFn: () => platform.db.library.list(profileId ?? 0),
    enabled: profileId !== null,
    staleTime: 30_000,
  });
  return {
    rows: query.data ?? [],
    isLoading: profileId !== null && query.isLoading,
    error: query.error instanceof Error ? query.error : null,
    refetch: () => void query.refetch(),
  };
}

/**
 * The status control for one title. Membership and status are the same row:
 * removing from the library drops the shelf state, while playback can promote
 * a planned title to watching without touching finished or dropped titles.
 */
export function useLibraryToggle(
  item: Pick<MediaSummary, 'id' | 'mediaType' | 'title' | 'posterPath'>,
  options: { finished?: boolean | undefined } = {},
): {
  inList: boolean;
  status: LibraryStatus | null;
  pending: boolean;
  toggle: () => Promise<void>;
  setStatus: (status: LibraryStatus | null, source?: LibraryStatusSource) => Promise<void>;
  startWatching: () => Promise<void>;
} {
  const platform = usePlatform();
  const { activeProfile } = useProfile();
  const queryClient = useQueryClient();
  const profileId = activeProfile?.id ?? null;
  const key = qk.library(profileId ?? 0);
  const query = useQuery({
    queryKey: key,
    queryFn: () => platform.db.library.list(profileId ?? 0),
    enabled: profileId !== null,
    staleTime: 30_000,
  });
  const rows = query.data;
  const current = useMemo(
    () =>
      (rows ?? []).find((row) => row.mediaType === item.mediaType && row.tmdbId === item.id) ??
      null,
    [rows, item.mediaType, item.id],
  );

  const autoCompleted = useRef(false);
  const finished = options.finished === true;
  // Never let automation guess before the shelf has loaded: a dropped title
  // must not be promoted just because its row was still in flight.
  const settled = query.isSuccess;

  const mutation = useMutation({
    mutationFn: async ({
      status,
      source,
    }: {
      status: LibraryStatus | null;
      source: LibraryStatusSource;
    }) => {
      if (profileId === null) throw new Error('No active profile');
      if (status === null) {
        await platform.db.library.remove(profileId, item.mediaType, item.id);
        return;
      }
      await platform.db.library.setStatus({
        profileId,
        mediaType: item.mediaType,
        tmdbId: item.id,
        title: item.title,
        posterPath: item.posterPath,
        status,
        source,
      });
    },
    onMutate: async ({ status, source }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<LibraryItem[]>(key) ?? [];
      const without = previous.filter(
        (row) => !(row.mediaType === item.mediaType && row.tmdbId === item.id),
      );
      if (status === null) {
        queryClient.setQueryData<LibraryItem[]>(key, without);
        return { previous };
      }
      const now = new Date().toISOString();
      const next: LibraryItem = {
        profileId: profileId ?? 0,
        mediaType: item.mediaType,
        tmdbId: item.id,
        title: item.title,
        posterPath: item.posterPath,
        addedAt: current?.addedAt ?? now,
        status,
        statusSource: source,
        statusChangedAt: now,
      };
      queryClient.setQueryData<LibraryItem[]>(key, [next, ...without]);
      return { previous };
    },
    onError: (_error, _next, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: key });
    },
  });
  const { mutateAsync } = mutation;

  // Completion is a fact, not a manual chore. The title page decides when the
  // evidence is strong enough (a film's position or a show's final episode);
  // this hook only refuses to override a deliberate finished or dropped state.
  useEffect(() => {
    if (!finished || !settled) {
      if (!finished) autoCompleted.current = false;
      return;
    }
    if (autoCompleted.current) return;
    if (current?.status === 'completed' || current?.status === 'dropped') return;
    // Any shelf the viewer set by hand is authoritative. Playback promotes a
    // planned title to watching with `auto`, after which completion may follow.
    if (current?.statusSource === 'user') return;
    autoCompleted.current = true;
    // One attempt per mount: a failed write must not turn into a retry loop,
    // and the next visit will reconcile the shelf again.
    void mutateAsync({ status: 'completed', source: 'auto' }).catch(() => undefined);
  }, [current?.status, current?.statusSource, finished, mutateAsync, settled]);

  return {
    inList: current !== null,
    status: current?.status ?? null,
    pending: mutation.isPending,
    toggle: async () => {
      // Before the shelf loads, adding could overwrite an existing finished or
      // dropped status. Wait for the query instead of guessing.
      if (!settled) return;
      await mutation.mutateAsync({
        status: current === null ? 'planned' : null,
        source: 'user',
      });
    },
    setStatus: async (status, source = 'user') => {
      await mutation.mutateAsync({ status, source });
    },
    startWatching: async () => {
      if (!settled || finished) return;
      const next = statusAfterPlayback(current?.status);
      if (next === null || next === current?.status) return;
      await mutateAsync({ status: next, source: 'auto' });
    },
  };
}

export function useProgressList(): LibraryState<ProgressRow> {
  const platform = usePlatform();
  const { activeProfile } = useProfile();
  const profileId = activeProfile?.id ?? null;
  const query = useQuery({
    queryKey: qk.progress(profileId ?? 0),
    queryFn: () => platform.db.progress.list(profileId ?? 0),
    enabled: profileId !== null,
    staleTime: 30_000,
  });
  return {
    rows: query.data ?? [],
    isLoading: profileId !== null && query.isLoading,
    error: query.error instanceof Error ? query.error : null,
    refetch: () => void query.refetch(),
  };
}

export function useRatings(): LibraryState<RatingRow> {
  const platform = usePlatform();
  const { activeProfile } = useProfile();
  const profileId = activeProfile?.id ?? null;
  const query = useQuery({
    queryKey: qk.ratings(profileId ?? 0),
    queryFn: () => platform.db.ratings.list(profileId ?? 0),
    enabled: profileId !== null,
    staleTime: 30_000,
  });
  return {
    rows: query.data ?? [],
    isLoading: profileId !== null && query.isLoading,
    error: query.error instanceof Error ? query.error : null,
    refetch: () => void query.refetch(),
  };
}

export function useHistory(limit?: number): LibraryState<HistoryRow> {
  const platform = usePlatform();
  const { activeProfile } = useProfile();
  const profileId = activeProfile?.id ?? null;
  const query = useQuery({
    queryKey: [...qk.history(profileId ?? 0), limit ?? 'all'] as const,
    queryFn: () => platform.db.history.list(profileId ?? 0, limit),
    enabled: profileId !== null,
    staleTime: 30_000,
  });
  return {
    rows: query.data ?? [],
    isLoading: profileId !== null && query.isLoading,
    error: query.error instanceof Error ? query.error : null,
    refetch: () => void query.refetch(),
  };
}

/**
 * Dismissing a Continue group shelves it as planned when the title is in the
 * library, keeping the resume point. Legacy progress with no library row is
 * removed instead, so the rail still clears without inventing a title.
 */
export function useRemoveFromContinue(): {
  remove: (rows: readonly ProgressRow[], libraryItem: LibraryItem | undefined) => Promise<void>;
  pending: boolean;
} {
  const platform = usePlatform();
  const { activeProfile } = useProfile();
  const queryClient = useQueryClient();
  const profileId = activeProfile?.id ?? null;

  const mutation = useMutation({
    mutationFn: async ({
      rows,
      libraryItem,
    }: {
      rows: readonly ProgressRow[];
      libraryItem: LibraryItem | undefined;
    }) => {
      if (profileId === null) throw new Error('No active profile');
      if (libraryItem) {
        await platform.db.library.setStatus({
          profileId,
          mediaType: libraryItem.mediaType,
          tmdbId: libraryItem.tmdbId,
          title: libraryItem.title,
          posterPath: libraryItem.posterPath,
          status: 'planned',
          source: 'user',
        });
        return;
      }
      for (const row of rows) {
        await platform.db.progress.remove(
          profileId,
          row.mediaType,
          row.tmdbId,
          row.season,
          row.episode,
        );
      }
    },
    onSettled: () => {
      if (profileId !== null) {
        void queryClient.invalidateQueries({ queryKey: qk.progress(profileId) });
        void queryClient.invalidateQueries({ queryKey: qk.library(profileId) });
      }
    },
  });

  return {
    remove: (rows, libraryItem) => mutation.mutateAsync({ rows, libraryItem }),
    pending: mutation.isPending,
  };
}

export function useEpisodeWatchState(): {
  setWatched: (input: {
    mediaType: MediaType;
    tmdbId: number;
    season: number;
    episode: number;
    watched: boolean;
    durationSeconds?: number | undefined;
  }) => Promise<void>;
  pending: boolean;
} {
  const platform = usePlatform();
  const { activeProfile } = useProfile();
  const queryClient = useQueryClient();
  const profileId = activeProfile?.id ?? null;

  const mutation = useMutation({
    mutationFn: async (input: {
      mediaType: MediaType;
      tmdbId: number;
      season: number;
      episode: number;
      watched: boolean;
      durationSeconds?: number | undefined;
    }) => {
      if (profileId === null) throw new Error('No active profile');
      if (!input.watched) {
        await platform.db.progress.remove(
          profileId,
          input.mediaType,
          input.tmdbId,
          input.season,
          input.episode,
        );
        return;
      }
      const duration = Math.max(1, Math.floor(input.durationSeconds ?? 1));
      await platform.db.progress.upsert({
        profileId,
        mediaType: input.mediaType,
        tmdbId: input.tmdbId,
        season: input.season,
        episode: input.episode,
        positionSeconds: duration,
        durationSeconds: duration,
      });
    },
    onSettled: () => {
      if (profileId !== null) {
        void queryClient.invalidateQueries({ queryKey: qk.progress(profileId) });
      }
    },
  });

  return {
    setWatched: (input) => mutation.mutateAsync(input),
    pending: mutation.isPending,
  };
}

export function useClearHistory(): {
  clear: () => Promise<void>;
  pending: boolean;
} {
  const platform = usePlatform();
  const { activeProfile } = useProfile();
  const queryClient = useQueryClient();
  const profileId = activeProfile?.id ?? null;

  const mutation = useMutation({
    mutationFn: async () => {
      if (profileId === null) throw new Error('No active profile');
      await platform.db.history.clear(profileId);
    },
    onSettled: () => {
      if (profileId !== null) {
        void queryClient.invalidateQueries({ queryKey: qk.history(profileId) });
      }
    },
  });

  return {
    clear: () => mutation.mutateAsync(),
    pending: mutation.isPending,
  };
}

export function useRating(mediaType: MediaType, tmdbId: number) {
  const platform = usePlatform();
  const { activeProfile } = useProfile();
  const queryClient = useQueryClient();
  const profileId = activeProfile?.id ?? null;
  const key = qk.rating(profileId ?? 0, mediaType, tmdbId);
  const query = useQuery({
    queryKey: key,
    queryFn: () => platform.db.ratings.get(profileId ?? 0, mediaType, tmdbId),
    enabled: profileId !== null,
  });

  const mutation = useMutation({
    mutationFn: async (value: -1 | 1 | null) => {
      if (profileId === null) throw new Error('No active profile');
      if (value === null) await platform.db.ratings.remove(profileId, mediaType, tmdbId);
      else await platform.db.ratings.set({ profileId, mediaType, tmdbId, value });
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: key });
    },
  });

  const value = query.data?.value ?? null;
  return {
    value,
    pending: mutation.isPending,
    set: async (next: -1 | 1 | null) => {
      await mutation.mutateAsync(next === value ? null : next);
    },
  };
}

export function libraryToSummary(row: LibraryItem): MediaSummary {
  return {
    id: row.tmdbId,
    mediaType: row.mediaType,
    title: row.title,
    overview: '',
    posterPath: row.posterPath,
    backdropPath: null,
    year: null,
    voteAverage: 0,
    voteCount: 0,
    genreIds: [],
    popularity: 0,
    adult: false,
    isSample: findSample(row.mediaType, row.tmdbId) !== null,
  };
}

export function progressPercent(row: ProgressRow): number {
  if (row.durationSeconds <= 0) return 0;
  return Math.min(100, Math.max(0, (row.positionSeconds / row.durationSeconds) * 100));
}
