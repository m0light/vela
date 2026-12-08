import type { SubtitleCue } from '@/lib/subtitles/types';
import type { MediaType } from '@/lib/types';
import {
  type CachedSubtitleTrack,
  type CachedSubtitleTrackInput,
  type HistoryRow,
  type LibraryItem,
  type LibraryStatus,
  type LibraryStatusInput,
  type LibraryStatusSource,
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

/**
 * The repository, expressed once over a tiny SQL executor. Electron wraps its
 * synchronous `node:sqlite` connection; Android and iOS wrap the async
 * `VelaNative.db` bridge. Keeping the SQL here means both shells run the same
 * statements and the same migration history.
 */

export type SqlValue = string | number | null;

export interface SqlRunResult {
  changes: number;
  lastInsertId: number;
}

export interface SqlExecutor {
  all(sql: string, params?: readonly SqlValue[]): Promise<unknown[]>;
  get(sql: string, params?: readonly SqlValue[]): Promise<unknown | null>;
  run(sql: string, params?: readonly SqlValue[]): Promise<SqlRunResult>;
  /** Multi-statement execution. Native adapters split this themselves. */
  exec(sql: string): Promise<void>;
}

interface ProfileRow {
  id: number;
  name: string;
  avatar: string;
  is_kids: number;
  created_at: string;
}

interface SettingRow {
  key: string;
  value: string;
}

interface LibraryRow {
  profile_id: number;
  media_type: MediaType;
  tmdb_id: number;
  title: string;
  poster_path: string | null;
  added_at: string;
  status: LibraryStatus;
  status_source: LibraryStatusSource;
  status_changed_at: string | null;
}

interface RatingDbRow {
  profile_id: number;
  media_type: MediaType;
  tmdb_id: number;
  value: number;
  updated_at: string;
}

interface ProgressDbRow {
  profile_id: number;
  media_type: MediaType;
  tmdb_id: number;
  season: number;
  episode: number;
  position_seconds: number;
  duration_seconds: number;
  updated_at: string;
}

interface HistoryDbRow {
  id: number;
  profile_id: number;
  media_type: MediaType;
  tmdb_id: number;
  season: number;
  episode: number;
  source_id: string;
  watched_at: string;
}

interface CacheRow {
  key: string;
  value: string;
  expires_at: number;
}

interface SubtitlePreferenceRow {
  media_key: string;
  source_key: string;
  track_id: string | null;
  updated_at: string;
}

interface SubtitleSyncDbRow {
  media_key: string;
  source_key: string;
  track_id: string;
  offset_ms: number;
  updated_at: string;
}

interface SubtitleCacheDbRow {
  track_id: string;
  provider: string;
  source_id: string;
  language: string;
  label: string;
  release: string | null;
  hearing_impaired: number;
  download_count: number;
  format: string | null;
  cues: string;
  updated_at: string;
}

function toProfile(row: ProfileRow): Profile {
  return {
    id: row.id,
    name: row.name,
    avatar: row.avatar,
    isKids: row.is_kids === 1,
    createdAt: row.created_at,
  };
}

function toLibrary(row: LibraryRow): LibraryItem {
  return {
    profileId: row.profile_id,
    mediaType: row.media_type,
    tmdbId: row.tmdb_id,
    title: row.title,
    posterPath: row.poster_path,
    addedAt: row.added_at,
    status: row.status,
    statusSource: row.status_source,
    statusChangedAt: row.status_changed_at ?? row.added_at,
  };
}

function toRating(row: RatingDbRow): RatingRow {
  return {
    profileId: row.profile_id,
    mediaType: row.media_type,
    tmdbId: row.tmdb_id,
    value: row.value === 1 ? 1 : -1,
    updatedAt: row.updated_at,
  };
}

function toProgress(row: ProgressDbRow): ProgressRow {
  return {
    profileId: row.profile_id,
    mediaType: row.media_type,
    tmdbId: row.tmdb_id,
    season: row.season,
    episode: row.episode,
    positionSeconds: row.position_seconds,
    durationSeconds: row.duration_seconds,
    updatedAt: row.updated_at,
  };
}

function toHistory(row: HistoryDbRow): HistoryRow {
  return {
    id: row.id,
    profileId: row.profile_id,
    mediaType: row.media_type,
    tmdbId: row.tmdb_id,
    season: row.season,
    episode: row.episode,
    sourceId: row.source_id,
    watchedAt: row.watched_at,
  };
}

function toSubtitlePreference(row: SubtitlePreferenceRow): SubtitlePreference {
  return {
    mediaKey: row.media_key,
    sourceKey: row.source_key,
    trackId: row.track_id,
    updatedAt: row.updated_at,
  };
}

function toSubtitleSync(row: SubtitleSyncDbRow): SubtitleSyncRow {
  return {
    mediaKey: row.media_key,
    sourceKey: row.source_key,
    trackId: row.track_id,
    offsetMs: row.offset_ms,
    updatedAt: row.updated_at,
  };
}

/** Cached cues are trusted local data, but a corrupt row must never block playback. */
function parseCachedCues(value: string): SubtitleCue[] {
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) return [];
    const cues: SubtitleCue[] = [];
    for (const cue of parsed) {
      if (typeof cue !== 'object' || cue === null) continue;
      const record = cue as Record<string, unknown>;
      if (
        typeof record.start !== 'number' ||
        typeof record.end !== 'number' ||
        typeof record.text !== 'string'
      ) {
        continue;
      }
      cues.push({ start: record.start, end: record.end, text: record.text });
    }
    return cues;
  } catch {
    return [];
  }
}

function toCachedSubtitleTrack(row: SubtitleCacheDbRow): CachedSubtitleTrack | null {
  const provider =
    row.provider === 'opensubtitles' ? 'opensubtitles' : row.provider === 'wyzie' ? 'wyzie' : null;
  if (!provider) return null;
  const cues = parseCachedCues(row.cues);
  if (cues.length === 0) return null;
  return {
    trackId: row.track_id,
    provider,
    sourceId: row.source_id,
    language: row.language,
    label: row.label,
    release: row.release,
    hearingImpaired: row.hearing_impaired === 1,
    downloadCount: row.download_count,
    format: row.format,
    cues,
    updatedAt: row.updated_at,
  };
}

/** SQLite stores text; ISO-8601 keeps ordering identical to the memory adapter. */
function now(): string {
  return new Date().toISOString();
}

/**
 * Splits a migration file into individual statements. The native bridges
 * (Android `SQLiteDatabase`, iOS `sqlite3`) execute one statement per call, so
 * comments are stripped and quoted semicolons are respected.
 */
export function splitSqlStatements(sql: string): string[] {
  const statements: string[] = [];
  let current = '';
  let quote: "'" | '"' | '`' | null = null;
  let lineComment = false;
  let blockComment = false;

  for (let index = 0; index < sql.length; index += 1) {
    const char = sql[index] ?? '';
    const next = sql[index + 1] ?? '';

    if (lineComment) {
      if (char === '\n') {
        lineComment = false;
        current += char;
      }
      continue;
    }
    if (blockComment) {
      if (char === '*' && next === '/') {
        blockComment = false;
        index += 1;
      }
      continue;
    }
    if (quote) {
      current += char;
      if (char === quote) {
        if (next === quote) {
          current += next;
          index += 1;
        } else {
          quote = null;
        }
      }
      continue;
    }
    if (char === '-' && next === '-') {
      lineComment = true;
      index += 1;
      continue;
    }
    if (char === '/' && next === '*') {
      blockComment = true;
      index += 1;
      continue;
    }
    if (char === "'" || char === '"' || char === '`') {
      quote = char;
      current += char;
      continue;
    }
    if (char === ';') {
      const statement = current.trim();
      if (statement) statements.push(statement);
      current = '';
      continue;
    }
    current += char;
  }

  const statement = current.trim();
  if (statement) statements.push(statement);
  return statements;
}

export function createSqlRepository(db: SqlExecutor): Repository {
  async function transaction(run: () => Promise<void>): Promise<void> {
    await db.exec('BEGIN');
    try {
      await run();
      await db.exec('COMMIT');
    } catch (error) {
      await db.exec('ROLLBACK');
      throw error;
    }
  }

  async function getProfile(id: number): Promise<Profile | null> {
    const row = (await db.get('SELECT * FROM profile WHERE id = ?', [id])) as ProfileRow | null;
    return row ? toProfile(row) : null;
  }

  async function writeSettings(values: Record<string, string>): Promise<void> {
    for (const [key, value] of Object.entries(values)) {
      await db.run(
        `INSERT INTO setting (key, value) VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
        [key, value],
      );
    }
  }

  return {
    profiles: {
      list: async (): Promise<Profile[]> => {
        const rows = (await db.all('SELECT * FROM profile ORDER BY id')) as ProfileRow[];
        return rows.map(toProfile);
      },
      create: async (input: NewProfile): Promise<Profile> => {
        const result = await db.run(
          'INSERT INTO profile (name, avatar, is_kids, created_at) VALUES (?, ?, ?, ?)',
          [input.name, input.avatar ?? 'default', input.isKids === true ? 1 : 0, now()],
        );
        const created = await getProfile(result.lastInsertId);
        if (!created) throw new Error('Failed to create profile');
        return created;
      },
      update: async (id: number, patch: ProfilePatch): Promise<Profile> => {
        const current = await getProfile(id);
        if (!current) throw new Error(`Profile ${id} not found`);
        await db.run('UPDATE profile SET name = ?, avatar = ?, is_kids = ? WHERE id = ?', [
          patch.name ?? current.name,
          patch.avatar ?? current.avatar,
          patch.isKids === undefined ? (current.isKids ? 1 : 0) : patch.isKids ? 1 : 0,
          id,
        ]);
        const updated = await getProfile(id);
        if (!updated) throw new Error('Failed to update profile');
        return updated;
      },
      remove: async (id: number): Promise<void> => {
        await db.run('DELETE FROM profile WHERE id = ?', [id]);
      },
    },

    settings: {
      get: async (key: string): Promise<string | null> => {
        const row = (await db.get('SELECT key, value FROM setting WHERE key = ?', [
          key,
        ])) as SettingRow | null;
        return row?.value ?? null;
      },
      getAll: async (): Promise<Record<string, string>> => {
        const rows = (await db.all('SELECT key, value FROM setting')) as SettingRow[];
        return Object.fromEntries(rows.map((row) => [row.key, row.value]));
      },
      set: async (key: string, value: string): Promise<void> => {
        await writeSettings({ [key]: value });
      },
      setMany: async (values: Record<string, string>): Promise<void> => {
        await transaction(() => writeSettings(values));
      },
    },

    library: {
      list: async (profileId: number): Promise<LibraryItem[]> => {
        const rows = (await db.all(
          'SELECT * FROM library WHERE profile_id = ? ORDER BY added_at DESC',
          [profileId],
        )) as LibraryRow[];
        return rows.map(toLibrary);
      },
      add: async (item: NewLibraryItem): Promise<LibraryItem> => {
        const timestamp = now();
        await db.run(
          `INSERT OR IGNORE INTO library
             (profile_id, media_type, tmdb_id, title, poster_path, added_at,
              status, status_source, status_changed_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            item.profileId,
            item.mediaType,
            item.tmdbId,
            item.title,
            item.posterPath ?? null,
            timestamp,
            item.status ?? 'planned',
            item.statusSource ?? 'user',
            timestamp,
          ],
        );
        const row = (await db.get(
          'SELECT * FROM library WHERE profile_id = ? AND media_type = ? AND tmdb_id = ?',
          [item.profileId, item.mediaType, item.tmdbId],
        )) as LibraryRow | null;
        if (!row) throw new Error('Failed to add library item');
        return toLibrary(row);
      },
      setStatus: async (input: LibraryStatusInput): Promise<void> => {
        const timestamp = now();
        await db.run(
          `INSERT INTO library
             (profile_id, media_type, tmdb_id, title, poster_path, added_at,
              status, status_source, status_changed_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(profile_id, media_type, tmdb_id) DO UPDATE SET
             status = excluded.status,
             status_source = excluded.status_source,
             status_changed_at = excluded.status_changed_at,
             poster_path = COALESCE(library.poster_path, excluded.poster_path)`,
          [
            input.profileId,
            input.mediaType,
            input.tmdbId,
            input.title,
            input.posterPath ?? null,
            timestamp,
            input.status,
            input.source,
            timestamp,
          ],
        );
      },
      remove: async (profileId: number, mediaType: MediaType, tmdbId: number): Promise<void> => {
        await db.run(
          'DELETE FROM library WHERE profile_id = ? AND media_type = ? AND tmdb_id = ?',
          [profileId, mediaType, tmdbId],
        );
      },
    },

    ratings: {
      list: async (profileId: number): Promise<RatingRow[]> => {
        const rows = (await db.all(
          'SELECT * FROM rating WHERE profile_id = ? ORDER BY updated_at DESC',
          [profileId],
        )) as RatingDbRow[];
        return rows.map(toRating);
      },
      get: async (
        profileId: number,
        mediaType: MediaType,
        tmdbId: number,
      ): Promise<RatingRow | null> => {
        const row = (await db.get(
          'SELECT * FROM rating WHERE profile_id = ? AND media_type = ? AND tmdb_id = ?',
          [profileId, mediaType, tmdbId],
        )) as RatingDbRow | null;
        return row ? toRating(row) : null;
      },
      set: async (row: Omit<RatingRow, 'updatedAt'>): Promise<void> => {
        await db.run(
          `INSERT INTO rating (profile_id, media_type, tmdb_id, value, updated_at)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(profile_id, media_type, tmdb_id) DO UPDATE SET
             value = excluded.value, updated_at = excluded.updated_at`,
          [row.profileId, row.mediaType, row.tmdbId, row.value, now()],
        );
      },
      remove: async (profileId: number, mediaType: MediaType, tmdbId: number): Promise<void> => {
        await db.run('DELETE FROM rating WHERE profile_id = ? AND media_type = ? AND tmdb_id = ?', [
          profileId,
          mediaType,
          tmdbId,
        ]);
      },
    },

    progress: {
      list: async (profileId: number): Promise<ProgressRow[]> => {
        const rows = (await db.all(
          'SELECT * FROM progress WHERE profile_id = ? ORDER BY updated_at DESC',
          [profileId],
        )) as ProgressDbRow[];
        return rows.map(toProgress);
      },
      upsert: async (input: ProgressInput): Promise<void> => {
        await db.run(
          `INSERT INTO progress (profile_id, media_type, tmdb_id, season, episode,
             position_seconds, duration_seconds, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(profile_id, media_type, tmdb_id, season, episode) DO UPDATE SET
             position_seconds = excluded.position_seconds,
             duration_seconds = excluded.duration_seconds,
             updated_at = excluded.updated_at`,
          [
            input.profileId,
            input.mediaType,
            input.tmdbId,
            input.season,
            input.episode,
            input.positionSeconds,
            input.durationSeconds,
            now(),
          ],
        );
      },
      remove: async (
        profileId: number,
        mediaType: MediaType,
        tmdbId: number,
        season: number,
        episode: number,
      ): Promise<void> => {
        await db.run(
          `DELETE FROM progress WHERE profile_id = ? AND media_type = ? AND tmdb_id = ?
           AND season = ? AND episode = ?`,
          [profileId, mediaType, tmdbId, season, episode],
        );
      },
    },

    history: {
      list: async (profileId: number, limit?: number): Promise<HistoryRow[]> => {
        const limitClause = limit === undefined ? '' : ' LIMIT ?';
        const rows = (await db.all(
          `SELECT * FROM history WHERE profile_id = ? ORDER BY watched_at DESC${limitClause}`,
          limit === undefined ? [profileId] : [profileId, limit],
        )) as HistoryDbRow[];
        return rows.map(toHistory);
      },
      add: async (row: NewHistoryRow): Promise<void> => {
        await db.run(
          `INSERT INTO history (profile_id, media_type, tmdb_id, season, episode, source_id, watched_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [row.profileId, row.mediaType, row.tmdbId, row.season, row.episode, row.sourceId, now()],
        );
      },
      clear: async (profileId: number): Promise<void> => {
        await db.run('DELETE FROM history WHERE profile_id = ?', [profileId]);
      },
    },

    metadataCache: {
      get: async (key: string): Promise<string | null> => {
        const row = (await db.get('SELECT * FROM metadata_cache WHERE key = ?', [
          key,
        ])) as CacheRow | null;
        if (!row || row.expires_at <= Date.now()) return null;
        return row.value;
      },
      set: async (key: string, value: string, expiresAt: number): Promise<void> => {
        await db.run(
          `INSERT INTO metadata_cache (key, value, expires_at) VALUES (?, ?, ?)
           ON CONFLICT(key) DO UPDATE SET value = excluded.value, expires_at = excluded.expires_at`,
          [key, value, expiresAt],
        );
      },
      clearAll: async (): Promise<void> => {
        await db.run('DELETE FROM metadata_cache');
      },
    },

    subtitles: {
      getPreference: async (
        mediaKey: string,
        sourceKey: string,
      ): Promise<SubtitlePreference | null> => {
        const row = (await db.get(
          'SELECT * FROM subtitle_preference WHERE media_key = ? AND source_key = ?',
          [mediaKey, sourceKey],
        )) as SubtitlePreferenceRow | null;
        return row ? toSubtitlePreference(row) : null;
      },
      setPreference: async (
        mediaKey: string,
        sourceKey: string,
        trackId: string | null,
      ): Promise<void> => {
        await db.run(
          `INSERT INTO subtitle_preference (media_key, source_key, track_id, updated_at)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(media_key, source_key) DO UPDATE SET
             track_id = excluded.track_id,
             updated_at = excluded.updated_at`,
          [mediaKey, sourceKey, trackId, now()],
        );
      },
      listSync: async (mediaKey: string, sourceKey: string): Promise<SubtitleSyncRow[]> => {
        const rows = (await db.all(
          `SELECT * FROM subtitle_sync
           WHERE media_key = ? AND source_key = ?
           ORDER BY updated_at DESC`,
          [mediaKey, sourceKey],
        )) as SubtitleSyncDbRow[];
        return rows.map(toSubtitleSync);
      },
      setSync: async (
        mediaKey: string,
        sourceKey: string,
        trackId: string,
        offsetMs: number,
      ): Promise<void> => {
        await db.run(
          `INSERT INTO subtitle_sync (media_key, source_key, track_id, offset_ms, updated_at)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(media_key, source_key, track_id) DO UPDATE SET
             offset_ms = excluded.offset_ms,
             updated_at = excluded.updated_at`,
          [mediaKey, sourceKey, trackId, Math.round(offsetMs), now()],
        );
      },
      getCachedTrack: async (trackId: string): Promise<CachedSubtitleTrack | null> => {
        const row = (await db.get('SELECT * FROM subtitle_cache WHERE track_id = ?', [
          trackId,
        ])) as SubtitleCacheDbRow | null;
        return row ? toCachedSubtitleTrack(row) : null;
      },
      putCachedTrack: async (track: CachedSubtitleTrackInput): Promise<void> => {
        await db.run(
          `INSERT INTO subtitle_cache
             (track_id, provider, source_id, language, label, release,
              hearing_impaired, download_count, format, cues, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(track_id) DO UPDATE SET
             provider = excluded.provider,
             source_id = excluded.source_id,
             language = excluded.language,
             label = excluded.label,
             release = excluded.release,
             hearing_impaired = excluded.hearing_impaired,
             download_count = excluded.download_count,
             format = excluded.format,
             cues = excluded.cues,
             updated_at = excluded.updated_at`,
          [
            track.trackId,
            track.provider,
            track.sourceId,
            track.language,
            track.label,
            track.release,
            track.hearingImpaired ? 1 : 0,
            track.downloadCount,
            track.format,
            JSON.stringify(track.cues),
            now(),
          ],
        );
        // Keep the cache bounded; the newest fifty files cover normal viewing
        // without letting a long-lived profile grow without limit.
        await db.run(
          `DELETE FROM subtitle_cache
           WHERE track_id NOT IN (
             SELECT track_id FROM subtitle_cache
             ORDER BY updated_at DESC, rowid DESC
             LIMIT 50
           )`,
        );
      },
    },
  };
}
