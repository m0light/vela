import type { MediaType } from '@/lib/types';
import {
  libraryKey,
  progressKey,
  type CachedSubtitleTrack,
  type CachedSubtitleTrackInput,
  type HistoryRow,
  type LibraryItem,
  type LibraryStatusInput,
  type MetadataCacheRow,
  type NewHistoryRow,
  type NewLibraryItem,
  type NewProfile,
  type Profile,
  type ProfilePatch,
  type ProgressInput,
  type ProgressRow,
  type RatingRow,
  type Repository,
  type SubtitlePreference,
  type SubtitleSyncRow,
} from './types';

interface MemoryState {
  profiles: Profile[];
  settings: Record<string, string>;
  library: LibraryItem[];
  ratings: RatingRow[];
  progress: ProgressRow[];
  history: HistoryRow[];
  cache: MetadataCacheRow[];
  subtitlePreferences: SubtitlePreference[];
  subtitleSyncs: SubtitleSyncRow[];
  nextProfileId: number;
  nextHistoryId: number;
}

function seed(): MemoryState {
  return {
    profiles: [
      { id: 1, name: 'Me', avatar: 'default', isKids: false, createdAt: new Date().toISOString() },
    ],
    settings: {},
    library: [],
    ratings: [],
    progress: [],
    history: [],
    cache: [],
    subtitlePreferences: [],
    subtitleSyncs: [],
    nextProfileId: 2,
    nextHistoryId: 1,
  };
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * Development/test implementation of Repository. With a persistKey it keeps a
 * small localStorage snapshot so browser previews survive a refresh; the data
 * is explicitly disposable and is never used in the desktop build.
 */
export class MemoryRepository implements Repository {
  private state: MemoryState;
  private readonly persistKey: string | undefined;
  /**
   * Parsed subtitle cues are large, so the browser preview keeps them in
   * memory instead of localStorage. Desktop and mobile use the SQL cache.
   */
  private readonly subtitleCache = new Map<string, CachedSubtitleTrack>();

  constructor(options: { persistKey?: string } = {}) {
    this.persistKey = options.persistKey;
    this.state = this.load();
  }

  private load(): MemoryState {
    if (!this.persistKey || typeof localStorage === 'undefined') return seed();
    try {
      const raw = localStorage.getItem(this.persistKey);
      if (!raw) return seed();
      // Older preview snapshots stored the library under `watchlist` and did
      // not have status fields. Normalise them in place rather than dropping
      // the viewer's saved titles.
      const parsed = JSON.parse(raw) as Partial<MemoryState> & {
        watchlist?: Partial<LibraryItem>[];
      };
      const stored = parsed.library ?? parsed.watchlist ?? [];
      const library = stored.map((row) => ({
        status: 'planned' as const,
        statusSource: 'user' as const,
        statusChangedAt: row.addedAt ?? new Date().toISOString(),
        ...row,
      })) as LibraryItem[];
      return { ...seed(), ...parsed, library };
    } catch {
      return seed();
    }
  }

  private save(): void {
    if (!this.persistKey || typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(this.persistKey, JSON.stringify(this.state));
    } catch {
      // Storage can be full or blocked; the in-memory copy remains usable.
    }
  }

  /** Test/dev helper: wipe everything, including the default profile. */
  reset(): void {
    this.state = seed();
    this.subtitleCache.clear();
    this.save();
  }

  readonly profiles = {
    list: async (): Promise<Profile[]> => clone(this.state.profiles),
    create: async (input: NewProfile): Promise<Profile> => {
      const profile: Profile = {
        id: this.state.nextProfileId++,
        name: input.name,
        avatar: input.avatar ?? 'default',
        isKids: input.isKids ?? false,
        createdAt: new Date().toISOString(),
      };
      this.state.profiles.push(profile);
      this.save();
      return clone(profile);
    },
    update: async (id: number, patch: ProfilePatch): Promise<Profile> => {
      const profile = this.state.profiles.find((p) => p.id === id);
      if (!profile) throw new Error(`Profile ${id} not found`);
      if (patch.name !== undefined) profile.name = patch.name;
      if (patch.avatar !== undefined) profile.avatar = patch.avatar;
      if (patch.isKids !== undefined) profile.isKids = patch.isKids;
      this.save();
      return clone(profile);
    },
    remove: async (id: number): Promise<void> => {
      this.state.profiles = this.state.profiles.filter((p) => p.id !== id);
      this.state.library = this.state.library.filter((w) => w.profileId !== id);
      this.state.ratings = this.state.ratings.filter((r) => r.profileId !== id);
      this.state.progress = this.state.progress.filter((p) => p.profileId !== id);
      this.state.history = this.state.history.filter((h) => h.profileId !== id);
      this.save();
    },
  };

  readonly settings = {
    get: async (key: string): Promise<string | null> => this.state.settings[key] ?? null,
    getAll: async (): Promise<Record<string, string>> => clone(this.state.settings),
    set: async (key: string, value: string): Promise<void> => {
      this.state.settings[key] = value;
      this.save();
    },
    setMany: async (values: Record<string, string>): Promise<void> => {
      Object.assign(this.state.settings, values);
      this.save();
    },
  };

  readonly library = {
    list: async (profileId: number): Promise<LibraryItem[]> =>
      clone(
        this.state.library
          .filter((w) => w.profileId === profileId)
          .sort((a, b) => b.addedAt.localeCompare(a.addedAt)),
      ),
    add: async (item: NewLibraryItem): Promise<LibraryItem> => {
      const key = libraryKey(item.profileId, item.mediaType, item.tmdbId);
      const existing = this.state.library.find(
        (w) => libraryKey(w.profileId, w.mediaType, w.tmdbId) === key,
      );
      if (existing) return clone(existing);
      const now = new Date().toISOString();
      const row: LibraryItem = {
        profileId: item.profileId,
        mediaType: item.mediaType,
        tmdbId: item.tmdbId,
        title: item.title,
        posterPath: item.posterPath ?? null,
        addedAt: now,
        status: item.status ?? 'planned',
        statusSource: item.statusSource ?? 'user',
        statusChangedAt: now,
      };
      this.state.library.push(row);
      this.save();
      return clone(row);
    },
    setStatus: async (input: LibraryStatusInput): Promise<void> => {
      const key = libraryKey(input.profileId, input.mediaType, input.tmdbId);
      const existing = this.state.library.find(
        (w) => libraryKey(w.profileId, w.mediaType, w.tmdbId) === key,
      );
      const now = new Date().toISOString();
      if (existing) {
        existing.status = input.status;
        existing.statusSource = input.source;
        existing.statusChangedAt = now;
        existing.posterPath ??= input.posterPath ?? null;
      } else {
        this.state.library.push({
          profileId: input.profileId,
          mediaType: input.mediaType,
          tmdbId: input.tmdbId,
          title: input.title,
          posterPath: input.posterPath ?? null,
          addedAt: now,
          status: input.status,
          statusSource: input.source,
          statusChangedAt: now,
        });
      }
      this.save();
    },
    remove: async (profileId: number, mediaType: MediaType, tmdbId: number): Promise<void> => {
      const key = libraryKey(profileId, mediaType, tmdbId);
      this.state.library = this.state.library.filter(
        (w) => libraryKey(w.profileId, w.mediaType, w.tmdbId) !== key,
      );
      this.save();
    },
  };

  readonly ratings = {
    list: async (profileId: number): Promise<RatingRow[]> =>
      clone(
        this.state.ratings
          .filter((r) => r.profileId === profileId)
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      ),
    get: async (
      profileId: number,
      mediaType: MediaType,
      tmdbId: number,
    ): Promise<RatingRow | null> =>
      clone(
        this.state.ratings.find(
          (r) => r.profileId === profileId && r.mediaType === mediaType && r.tmdbId === tmdbId,
        ) ?? null,
      ),
    set: async (row: Omit<RatingRow, 'updatedAt'>): Promise<void> => {
      const existing = this.state.ratings.find(
        (r) =>
          r.profileId === row.profileId && r.mediaType === row.mediaType && r.tmdbId === row.tmdbId,
      );
      if (existing) {
        existing.value = row.value;
        existing.updatedAt = new Date().toISOString();
      } else {
        this.state.ratings.push({ ...row, updatedAt: new Date().toISOString() });
      }
      this.save();
    },
    remove: async (profileId: number, mediaType: MediaType, tmdbId: number): Promise<void> => {
      this.state.ratings = this.state.ratings.filter(
        (r) => !(r.profileId === profileId && r.mediaType === mediaType && r.tmdbId === tmdbId),
      );
      this.save();
    },
  };

  readonly progress = {
    list: async (profileId: number): Promise<ProgressRow[]> =>
      clone(
        this.state.progress
          .filter((p) => p.profileId === profileId)
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      ),
    upsert: async (input: ProgressInput): Promise<void> => {
      const key = progressKey(
        input.profileId,
        input.mediaType,
        input.tmdbId,
        input.season,
        input.episode,
      );
      const existing = this.state.progress.find(
        (p) => progressKey(p.profileId, p.mediaType, p.tmdbId, p.season, p.episode) === key,
      );
      const now = new Date().toISOString();
      if (existing) {
        Object.assign(existing, input, { updatedAt: now });
      } else {
        this.state.progress.push({ ...input, updatedAt: now });
      }
      this.save();
    },
    remove: async (
      profileId: number,
      mediaType: MediaType,
      tmdbId: number,
      season: number,
      episode: number,
    ): Promise<void> => {
      const key = progressKey(profileId, mediaType, tmdbId, season, episode);
      this.state.progress = this.state.progress.filter(
        (p) => progressKey(p.profileId, p.mediaType, p.tmdbId, p.season, p.episode) !== key,
      );
      this.save();
    },
  };

  readonly history = {
    list: async (profileId: number, limit?: number): Promise<HistoryRow[]> => {
      const rows = this.state.history
        .filter((h) => h.profileId === profileId)
        .sort((a, b) => b.watchedAt.localeCompare(a.watchedAt));
      return clone(limit === undefined ? rows : rows.slice(0, limit));
    },
    add: async (row: NewHistoryRow): Promise<void> => {
      this.state.history.push({
        ...row,
        id: this.state.nextHistoryId++,
        watchedAt: new Date().toISOString(),
      });
      this.save();
    },
    clear: async (profileId: number): Promise<void> => {
      this.state.history = this.state.history.filter((h) => h.profileId !== profileId);
      this.save();
    },
  };

  readonly metadataCache = {
    get: async (key: string): Promise<string | null> => {
      const row = this.state.cache.find((c) => c.key === key);
      if (!row || row.expiresAt <= Date.now()) return null;
      return row.value;
    },
    set: async (key: string, value: string, expiresAt: number): Promise<void> => {
      const row = this.state.cache.find((c) => c.key === key);
      if (row) {
        row.value = value;
        row.expiresAt = expiresAt;
      } else {
        this.state.cache.push({ key, value, expiresAt });
      }
      this.save();
    },
    clearAll: async (): Promise<void> => {
      this.state.cache = [];
      this.save();
    },
  };

  readonly subtitles = {
    getPreference: async (
      mediaKey: string,
      sourceKey: string,
    ): Promise<SubtitlePreference | null> => {
      const row = this.state.subtitlePreferences.find(
        (item) => item.mediaKey === mediaKey && item.sourceKey === sourceKey,
      );
      return row ? clone(row) : null;
    },
    setPreference: async (
      mediaKey: string,
      sourceKey: string,
      trackId: string | null,
    ): Promise<void> => {
      const row = this.state.subtitlePreferences.find(
        (item) => item.mediaKey === mediaKey && item.sourceKey === sourceKey,
      );
      const updatedAt = new Date().toISOString();
      if (row) {
        row.trackId = trackId;
        row.updatedAt = updatedAt;
      } else {
        this.state.subtitlePreferences.push({ mediaKey, sourceKey, trackId, updatedAt });
      }
      this.save();
    },
    listSync: async (mediaKey: string, sourceKey: string): Promise<SubtitleSyncRow[]> =>
      clone(
        this.state.subtitleSyncs
          .filter((row) => row.mediaKey === mediaKey && row.sourceKey === sourceKey)
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      ),
    setSync: async (
      mediaKey: string,
      sourceKey: string,
      trackId: string,
      offsetMs: number,
    ): Promise<void> => {
      const row = this.state.subtitleSyncs.find(
        (item) =>
          item.mediaKey === mediaKey && item.sourceKey === sourceKey && item.trackId === trackId,
      );
      const updatedAt = new Date().toISOString();
      const rounded = Math.round(offsetMs);
      if (row) {
        row.offsetMs = rounded;
        row.updatedAt = updatedAt;
      } else {
        this.state.subtitleSyncs.push({
          mediaKey,
          sourceKey,
          trackId,
          offsetMs: rounded,
          updatedAt,
        });
      }
      this.save();
    },
    getCachedTrack: async (trackId: string): Promise<CachedSubtitleTrack | null> => {
      const row = this.subtitleCache.get(trackId);
      return row ? clone(row) : null;
    },
    putCachedTrack: async (track: CachedSubtitleTrackInput): Promise<void> => {
      const row: CachedSubtitleTrack = {
        ...clone(track),
        updatedAt: new Date().toISOString(),
      };
      // Re-insert so the map's iteration order stays newest-last for pruning.
      this.subtitleCache.delete(track.trackId);
      this.subtitleCache.set(track.trackId, row);
      while (this.subtitleCache.size > 50) {
        const oldest = this.subtitleCache.keys().next().value;
        if (oldest === undefined) break;
        this.subtitleCache.delete(oldest);
      }
    },
  };
}
