import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { usePlatform } from '@/lib/platform/provider';
import { LOCALE_SCOPED_QUERY_ROOTS } from '@/lib/api/query-keys';
import {
  DEFAULT_SETTINGS,
  mergeSettings,
  detectLocale,
  type Settings,
  type SettingsPatch,
} from './schema';
import { loadSettings, saveSettings, SETTINGS_QUERY_KEY } from './storage';

function currentSettings(queryClient: ReturnType<typeof useQueryClient>): Settings {
  return (
    queryClient.getQueryData<Settings>(SETTINGS_QUERY_KEY) ?? {
      ...DEFAULT_SETTINGS,
      ...detectLocale(),
    }
  );
}

export function useSettings(): {
  settings: Settings;
  isLoading: boolean;
  isSaving: boolean;
  error: Error | null;
  saveError: Error | null;
  update: (patch: SettingsPatch) => void;
  updateAsync: (patch: SettingsPatch) => Promise<void>;
} {
  const platform = usePlatform();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: SETTINGS_QUERY_KEY,
    queryFn: () => loadSettings(platform.db),
    staleTime: Infinity,
  });

  const mutation = useMutation({
    mutationFn: async (patch: SettingsPatch) => {
      // onMutate has already applied the patch optimistically, so merge from
      // the cache. This also makes rapid successive edits compose correctly.
      const current = currentSettings(queryClient);
      const next = mergeSettings(current, patch);
      await saveSettings(platform.db, next);
      return { next };
    },
    onMutate: (patch) => {
      const previous = currentSettings(queryClient);
      const next = mergeSettings(previous, patch);
      queryClient.setQueryData(SETTINGS_QUERY_KEY, next);
      return { previous };
    },
    onError: (_error, _patch, context) => {
      if (context?.previous) {
        queryClient.setQueryData(SETTINGS_QUERY_KEY, context.previous);
      }
    },
    onSuccess: ({ next }, patch) => {
      queryClient.setQueryData(SETTINGS_QUERY_KEY, next);
      if (patch.language !== undefined || patch.country !== undefined) {
        for (const root of LOCALE_SCOPED_QUERY_ROOTS) {
          void queryClient.invalidateQueries({ queryKey: [root] });
        }
      }
    },
  });

  return {
    settings: query.data ?? DEFAULT_SETTINGS,
    isLoading: query.isLoading,
    isSaving: mutation.isPending,
    error: query.error instanceof Error ? query.error : null,
    saveError: mutation.error instanceof Error ? mutation.error : null,
    update: mutation.mutate,
    updateAsync: async (patch: SettingsPatch) => {
      await mutation.mutateAsync(patch);
    },
  };
}

export function useSetting<K extends keyof Settings>(key: K): Settings[K] {
  return useSettings().settings[key];
}
