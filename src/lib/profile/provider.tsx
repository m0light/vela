import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { NewProfile, Profile, ProfilePatch } from '@/lib/db/types';
import { usePlatform } from '@/lib/platform/provider';

interface ProfileContextValue {
  profiles: Profile[];
  activeProfile: Profile | null;
  isLoading: boolean;
  switchProfile: (id: number) => Promise<void>;
  createProfile: (input: NewProfile) => Promise<Profile>;
  updateProfile: (id: number, patch: ProfilePatch) => Promise<Profile>;
  removeProfile: (id: number) => Promise<void>;
  refresh: () => Promise<void>;
}

const ProfileContext = createContext<ProfileContextValue | null>(null);

const PROFILE_SCOPED_ROOTS = ['library', 'progress', 'history', 'rating'] as const;

async function readActiveProfileId(
  repository: ReturnType<typeof usePlatform>['db'],
): Promise<number | null> {
  const raw = await repository.settings.get('activeProfileId');
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return typeof parsed === 'number' ? parsed : null;
  } catch {
    return null;
  }
}

export function ProfileProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const platform = usePlatform();
  const queryClient = useQueryClient();
  const [activeId, setActiveId] = useState<number | null>(null);

  const profilesQuery = useQuery({
    queryKey: ['profiles'],
    queryFn: () => platform.db.profiles.list(),
    staleTime: 5 * 60_000,
  });
  const storedQuery = useQuery({
    queryKey: ['setting', 'activeProfileId'],
    queryFn: () => readActiveProfileId(platform.db),
    staleTime: Infinity,
  });

  useEffect(() => {
    if (activeId !== null) return;
    const profiles = profilesQuery.data;
    if (!profiles) return;
    if (profiles.length === 0) {
      void platform.db.profiles
        .create({ name: 'Me' })
        .then(() => queryClient.invalidateQueries({ queryKey: ['profiles'] }));
      return;
    }
    const stored = storedQuery.data;
    const candidate = profiles.find((p) => p.id === stored)?.id ?? profiles[0]?.id;
    if (candidate !== undefined) setActiveId(candidate);
  }, [activeId, profilesQuery.data, storedQuery.data, platform.db, queryClient]);

  const value = useMemo<ProfileContextValue>(() => {
    const profiles = profilesQuery.data ?? [];
    const activeProfile = profiles.find((p) => p.id === activeId) ?? null;

    const invalidateProfileData = async (): Promise<void> => {
      await Promise.all(
        PROFILE_SCOPED_ROOTS.map((root) => queryClient.invalidateQueries({ queryKey: [root] })),
      );
    };

    const persistActive = async (id: number): Promise<void> => {
      setActiveId(id);
      await platform.db.settings.set('activeProfileId', JSON.stringify(id));
      await queryClient.invalidateQueries({ queryKey: ['setting', 'activeProfileId'] });
      await invalidateProfileData();
    };

    return {
      profiles,
      activeProfile,
      isLoading: profilesQuery.isLoading || (profiles.length > 0 && activeProfile === null),
      switchProfile: persistActive,
      createProfile: async (input: NewProfile) => {
        const created = await platform.db.profiles.create(input);
        await queryClient.invalidateQueries({ queryKey: ['profiles'] });
        await persistActive(created.id);
        return created;
      },
      updateProfile: async (id: number, patch: ProfilePatch) => {
        const updated = await platform.db.profiles.update(id, patch);
        await queryClient.invalidateQueries({ queryKey: ['profiles'] });
        return updated;
      },
      removeProfile: async (id: number) => {
        if (profiles.length <= 1) {
          throw new Error('cannot_delete_last_profile');
        }
        await platform.db.profiles.remove(id);
        if (activeId === id) {
          const next = profiles.find((profile) => profile.id !== id);
          if (next) await persistActive(next.id);
        }
        await queryClient.invalidateQueries({ queryKey: ['profiles'] });
        await invalidateProfileData();
      },
      refresh: async () => {
        await queryClient.invalidateQueries({ queryKey: ['profiles'] });
      },
    };
  }, [activeId, platform.db, profilesQuery.data, profilesQuery.isLoading, queryClient]);

  return <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>;
}

export function useProfile(): ProfileContextValue {
  const context = useContext(ProfileContext);
  if (!context) throw new Error('useProfile must be used inside ProfileProvider');
  return context;
}

export function useActiveProfileId(): number | null {
  return useProfile().activeProfile?.id ?? null;
}
