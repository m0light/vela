import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { usePlatform } from '@/lib/platform/provider';
import type { SecretKey } from '@/lib/platform/types';

export interface SecretStatus {
  tmdb: boolean;
  /** True when the catalog is enabled by a credential compiled into the build. */
  tmdbBuiltin: boolean;
  jellyfin: boolean;
  /** True when the official IMDb rating layer is configured for this build. */
  imdb: boolean;
  /** True when OpenSubtitles can be used from this shell. */
  openSubtitles: boolean;
  openSubtitlesBuiltin: boolean;
  /** True when a download account is stored. */
  openSubtitlesAccount: boolean;
  /** True when Wyzie can be used from this shell. */
  wyzie: boolean;
  wyzieBuiltin: boolean;
}

const STATUS_KEY = ['secret-status'] as const;

/** Only booleans ever reach the UI; secret values stay in the keychain. */
export function useSecretStatus(): {
  status: SecretStatus;
  isLoading: boolean;
  set: (key: SecretKey, value: string) => Promise<void>;
  remove: (key: SecretKey) => Promise<void>;
  refresh: () => Promise<void>;
} {
  const platform = usePlatform();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: STATUS_KEY,
    queryFn: async (): Promise<SecretStatus> => {
      const [keychainTmdb, jellyfin, metadata, imdb, subtitles] = await Promise.all([
        platform.secrets.exists('TmdbApiKey'),
        platform.secrets.exists('JellyfinToken'),
        platform.metadata.tmdbStatus(),
        platform.metadata.imdbStatus(),
        platform.subtitles
          ? platform.subtitles.status()
          : Promise.resolve({
              openSubtitles: { configured: false, builtin: false, account: false },
              wyzie: { configured: false, builtin: false },
            }),
      ]);

      return {
        tmdb: keychainTmdb || metadata.source !== 'none',
        tmdbBuiltin: !keychainTmdb && metadata.source === 'builtin',
        jellyfin,
        imdb: imdb.configured,
        openSubtitles: subtitles.openSubtitles.configured,
        openSubtitlesBuiltin: subtitles.openSubtitles.builtin,
        openSubtitlesAccount: subtitles.openSubtitles.account,
        wyzie: subtitles.wyzie.configured,
        wyzieBuiltin: subtitles.wyzie.builtin,
      };
    },
    staleTime: 30_000,
  });

  const update = async (key: SecretKey, value: string | null): Promise<void> => {
    if (value === null) await platform.secrets.delete(key);
    else await platform.secrets.set(key, value);
    await queryClient.invalidateQueries({ queryKey: STATUS_KEY });
  };

  const mutation = useMutation({
    mutationFn: ({ key, value }: { key: SecretKey; value: string | null }) => update(key, value),
  });

  return {
    status: query.data ?? {
      tmdb: false,
      tmdbBuiltin: false,
      jellyfin: false,
      imdb: false,
      openSubtitles: false,
      openSubtitlesBuiltin: false,
      openSubtitlesAccount: false,
      wyzie: false,
      wyzieBuiltin: false,
    },
    isLoading: query.isLoading,
    set: (key, value) => mutation.mutateAsync({ key, value }),
    remove: (key) => mutation.mutateAsync({ key, value: null }),
    refresh: async () => {
      await queryClient.invalidateQueries({ queryKey: STATUS_KEY });
    },
  };
}
