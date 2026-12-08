import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { configureDatabase } from '../../../electron/connection';
import { applyMigrations } from '../../../electron/migrate';
import { MIGRATIONS } from '../../../electron/migrations';
import { invokeRepository, SqliteRepository } from '../../../electron/repository';
import { createIpcRepository } from './client';
import { MemoryRepository } from './memory';
import { openNativeRepository } from '../platform/native/db';
import type { VelaNativeBridge } from '../platform/native/bridge';
import type { Repository } from './types';

interface Adapter {
  name: string;
  create():
    | { repository: Repository; dispose: () => void }
    | Promise<{ repository: Repository; dispose: () => void }>;
}

function createSqliteRepository(): { repository: SqliteRepository; dispose: () => void } {
  const db = new DatabaseSync(':memory:');
  configureDatabase(db);
  applyMigrations(db, MIGRATIONS);
  return { repository: new SqliteRepository(db), dispose: () => db.close() };
}

const memoryAdapter: Adapter = {
  name: 'MemoryRepository',
  create() {
    return { repository: new MemoryRepository(), dispose: () => undefined };
  },
};

const sqliteAdapter: Adapter = {
  name: 'SqliteRepository',
  create() {
    const { repository, dispose } = createSqliteRepository();
    return { repository, dispose };
  },
};

const ipcAdapter: Adapter = {
  name: 'IPC repository client',
  create() {
    const { repository: sqlite, dispose } = createSqliteRepository();
    const repository = createIpcRepository((command) => invokeRepository(sqlite, command));
    return { repository, dispose };
  },
};

/**
 * The mobile path: the shared async repository over a fake `VelaNative.db`
 * bridge. The fake executes against real in-process SQLite, so this adapter
 * covers the bridge serialization and the migration splitter, not a mocked
 * repository.
 */
const nativeBridgeAdapter: Adapter = {
  name: 'Native bridge repository',
  async create() {
    const db = new DatabaseSync(':memory:');
    db.exec('PRAGMA foreign_keys = ON');
    const bridge = {
      async dbOpen() {
        return undefined;
      },
      async dbExecute({ sql, params }: { sql: string; params: (string | number | null)[] }) {
        const result = db.prepare(sql).run(...params);
        return {
          changes: Number(result.changes),
          lastInsertId: Number(result.lastInsertRowid),
        };
      },
      async dbQuery({ sql, params }: { sql: string; params: (string | number | null)[] }) {
        return { rows: db.prepare(sql).all(...params) as Record<string, string | number | null>[] };
      },
    } as unknown as VelaNativeBridge;
    const repository = await openNativeRepository(bridge, 'contract.db');
    return { repository, dispose: () => db.close() };
  },
};

function expectIsoTimestamp(value: string): void {
  expect(new Date(value).toISOString()).toBe(value);
}

function describeRepositoryContract(adapter: Adapter): void {
  describe(`Repository contract: ${adapter.name}`, () => {
    let repository: Repository;
    let dispose: () => void;

    beforeEach(async () => {
      const created = await adapter.create();
      repository = created.repository;
      dispose = created.dispose;
    });

    afterEach(() => {
      dispose();
    });

    it('seeds the default profile', async () => {
      const profiles = await repository.profiles.list();
      expect(profiles).toHaveLength(1);
      expect(profiles[0]).toMatchObject({ id: 1, name: 'Me', avatar: 'default', isKids: false });
      expectIsoTimestamp(profiles[0]?.createdAt ?? '');
    });

    it('creates, updates and removes profiles', async () => {
      const created = await repository.profiles.create({ name: 'Sam', isKids: true });
      expect(created).toMatchObject({ name: 'Sam', avatar: 'default', isKids: true });
      expectIsoTimestamp(created.createdAt);

      const updated = await repository.profiles.update(created.id, { name: 'Sammy' });
      expect(updated).toMatchObject({ id: created.id, name: 'Sammy', isKids: true });

      expect((await repository.profiles.list()).map((profile) => profile.id)).toContain(created.id);
      await repository.profiles.remove(created.id);
      expect((await repository.profiles.list()).map((profile) => profile.id)).not.toContain(
        created.id,
      );
    });

    it('stores settings independently and overwrites them', async () => {
      await repository.settings.set('country', '"GB"');
      await repository.settings.set('reduceMotion', 'true');
      expect(await repository.settings.get('country')).toBe('"GB"');
      expect(await repository.settings.getAll()).toEqual({
        country: '"GB"',
        reduceMotion: 'true',
      });

      await repository.settings.setMany({ country: '"FR"', theme: '"light"' });
      expect(await repository.settings.get('country')).toBe('"FR"');
      expect(await repository.settings.get('theme')).toBe('"light"');
      expect(await repository.settings.get('reduceMotion')).toBe('true');
    });

    it('adds library items idempotently and isolates profiles', async () => {
      const added = await repository.library.add({
        profileId: 1,
        mediaType: 'movie',
        tmdbId: 550,
        title: 'Fight Club',
      });
      expect(added.posterPath).toBeNull();
      expect(added).toMatchObject({ status: 'planned', statusSource: 'user' });
      expectIsoTimestamp(added.addedAt);
      expectIsoTimestamp(added.statusChangedAt);

      const again = await repository.library.add({
        profileId: 1,
        mediaType: 'movie',
        tmdbId: 550,
        title: 'Fight Club',
      });
      expect(again.addedAt).toBe(added.addedAt);

      await repository.library.add({
        profileId: 1,
        mediaType: 'tv',
        tmdbId: 1399,
        title: 'Game of Thrones',
      });
      expect(await repository.library.list(1)).toHaveLength(2);
      expect(await repository.library.list(2)).toHaveLength(0);

      await repository.library.remove(1, 'movie', 550);
      expect(await repository.library.list(1)).toEqual([
        expect.objectContaining({ mediaType: 'tv', tmdbId: 1399 }),
      ]);
    });

    it('changes status, records its source, and creates the row when missing', async () => {
      await repository.library.setStatus({
        profileId: 1,
        mediaType: 'movie',
        tmdbId: 550,
        title: 'Fight Club',
        status: 'watching',
        source: 'auto',
      });
      expect(await repository.library.list(1)).toEqual([
        expect.objectContaining({
          tmdbId: 550,
          status: 'watching',
          statusSource: 'auto',
        }),
      ]);

      await repository.library.setStatus({
        profileId: 1,
        mediaType: 'movie',
        tmdbId: 550,
        title: 'Fight Club',
        status: 'completed',
        source: 'user',
      });
      const after = (await repository.library.list(1))[0];
      expect(after).toMatchObject({ status: 'completed', statusSource: 'user' });
      expectIsoTimestamp(after?.statusChangedAt ?? '');

      // Adding again must not reset a deliberate status.
      await repository.library.add({
        profileId: 1,
        mediaType: 'movie',
        tmdbId: 550,
        title: 'Fight Club',
      });
      expect((await repository.library.list(1))[0]).toMatchObject({ status: 'completed' });
    });

    it('lists, overwrites and removes ratings', async () => {
      const other = await repository.profiles.create({ name: 'Other' });
      await repository.ratings.set({ profileId: 1, mediaType: 'movie', tmdbId: 550, value: 1 });
      await repository.ratings.set({ profileId: 1, mediaType: 'tv', tmdbId: 1399, value: -1 });
      await repository.ratings.set({
        profileId: other.id,
        mediaType: 'movie',
        tmdbId: 680,
        value: 1,
      });

      expect(await repository.ratings.list(1)).toHaveLength(2);
      expect(await repository.ratings.list(other.id)).toHaveLength(1);

      const rating = await repository.ratings.get(1, 'movie', 550);
      expect(rating).toMatchObject({ value: 1 });
      expectIsoTimestamp(rating?.updatedAt ?? '');

      await repository.ratings.set({ profileId: 1, mediaType: 'movie', tmdbId: 550, value: -1 });
      expect(await repository.ratings.get(1, 'movie', 550)).toMatchObject({ value: -1 });

      await repository.ratings.remove(1, 'movie', 550);
      expect(await repository.ratings.get(1, 'movie', 550)).toBeNull();
      expect(await repository.ratings.list(1)).toHaveLength(1);
    });

    it('upserts progress per episode and removes it', async () => {
      const base = {
        profileId: 1,
        mediaType: 'tv' as const,
        tmdbId: 1399,
        season: 1,
        episode: 2,
        durationSeconds: 3000,
      };
      await repository.progress.upsert({ ...base, positionSeconds: 120 });
      await repository.progress.upsert({ ...base, positionSeconds: 240 });
      await repository.progress.upsert({ ...base, episode: 3, positionSeconds: 60 });

      const rows = await repository.progress.list(1);
      expect(rows).toHaveLength(2);
      expect(rows.find((row) => row.episode === 2)).toMatchObject({ positionSeconds: 240 });
      expectIsoTimestamp(rows[0]?.updatedAt ?? '');

      await repository.progress.remove(1, 'tv', 1399, 1, 2);
      expect(await repository.progress.list(1)).toEqual([
        expect.objectContaining({ episode: 3, positionSeconds: 60 }),
      ]);
    });

    it('adds, limits and clears history', async () => {
      const row = {
        profileId: 1,
        mediaType: 'tv' as const,
        tmdbId: 1399,
        season: 1,
        episode: 1,
        sourceId: 'source-a',
      };
      await repository.history.add(row);
      await repository.history.add({ ...row, episode: 2, sourceId: 'source-b' });

      expect(await repository.history.list(1)).toHaveLength(2);
      const limited = await repository.history.list(1, 1);
      expect(limited).toHaveLength(1);
      expectIsoTimestamp(limited[0]?.watchedAt ?? '');

      await repository.history.clear(1);
      expect(await repository.history.list(1)).toHaveLength(0);
    });

    it('expires metadata cache entries and clears them all', async () => {
      await repository.metadataCache.set('expired', 'old', Date.now() - 1);
      expect(await repository.metadataCache.get('expired')).toBeNull();

      await repository.metadataCache.set('fresh', 'value', Date.now() + 60_000);
      expect(await repository.metadataCache.get('fresh')).toBe('value');

      await repository.metadataCache.clearAll();
      expect(await repository.metadataCache.get('fresh')).toBeNull();
    });

    it('remembers subtitle preferences, offsets and cached cues per source', async () => {
      const mediaKey = '27205|movie|||tt1375666';
      const sourceKey = 'vidspark.to:auto';
      expect(await repository.subtitles.getPreference(mediaKey, sourceKey)).toBeNull();

      await repository.subtitles.setPreference(mediaKey, sourceKey, 'opensubtitles:11');
      const preference = await repository.subtitles.getPreference(mediaKey, sourceKey);
      expect(preference).toMatchObject({
        mediaKey,
        sourceKey,
        trackId: 'opensubtitles:11',
      });
      expectIsoTimestamp(preference?.updatedAt ?? '');

      await repository.subtitles.setSync(mediaKey, sourceKey, 'opensubtitles:11', 2300);
      await repository.subtitles.setSync(mediaKey, sourceKey, 'opensubtitles:12', -400);
      const syncs = await repository.subtitles.listSync(mediaKey, sourceKey);
      expect(syncs).toHaveLength(2);
      expect(syncs.find((row) => row.trackId === 'opensubtitles:11')?.offsetMs).toBe(2300);
      expectIsoTimestamp(syncs[0]?.updatedAt ?? '');

      const cached = {
        trackId: 'opensubtitles:11',
        provider: 'opensubtitles' as const,
        sourceId: '11',
        language: 'ar',
        label: 'Inception Arabic',
        release: 'Inception.2010.1080p',
        hearingImpaired: false,
        downloadCount: 10,
        format: 'srt',
        cues: [{ start: 1, end: 2, text: 'مرحبا' }],
      };
      await repository.subtitles.putCachedTrack(cached);
      const stored = await repository.subtitles.getCachedTrack(cached.trackId);
      expect(stored).toMatchObject({ ...cached, cues: cached.cues });
      expectIsoTimestamp(stored?.updatedAt ?? '');
      expect(await repository.subtitles.getCachedTrack('missing')).toBeNull();

      await repository.subtitles.setPreference(mediaKey, sourceKey, null);
      expect(await repository.subtitles.getPreference(mediaKey, sourceKey)).toMatchObject({
        trackId: null,
      });
    });

    it('keeps only the newest cached subtitle files', async () => {
      for (let index = 0; index < 55; index += 1) {
        await repository.subtitles.putCachedTrack({
          trackId: `opensubtitles:${index + 1}`,
          provider: 'opensubtitles',
          sourceId: String(index + 1),
          language: 'ar',
          label: `Track ${index}`,
          release: null,
          hearingImpaired: false,
          downloadCount: index,
          format: 'srt',
          cues: [{ start: 0, end: 1, text: `line ${index}` }],
        });
      }
      expect(await repository.subtitles.getCachedTrack('opensubtitles:1')).toBeNull();
      expect(await repository.subtitles.getCachedTrack('opensubtitles:55')).not.toBeNull();
    });

    it('cascades profile deletion to user data', async () => {
      const profile = await repository.profiles.create({ name: 'Temporary' });
      await repository.library.add({
        profileId: profile.id,
        mediaType: 'movie',
        tmdbId: 550,
        title: 'Fight Club',
      });
      await repository.ratings.set({
        profileId: profile.id,
        mediaType: 'movie',
        tmdbId: 550,
        value: 1,
      });
      await repository.progress.upsert({
        profileId: profile.id,
        mediaType: 'movie',
        tmdbId: 550,
        season: 0,
        episode: 0,
        positionSeconds: 60,
        durationSeconds: 1000,
      });
      await repository.history.add({
        profileId: profile.id,
        mediaType: 'movie',
        tmdbId: 550,
        season: 0,
        episode: 0,
        sourceId: 'source',
      });

      await repository.profiles.remove(profile.id);

      expect(await repository.library.list(profile.id)).toHaveLength(0);
      expect(await repository.ratings.list(profile.id)).toHaveLength(0);
      expect(await repository.progress.list(profile.id)).toHaveLength(0);
      expect(await repository.history.list(profile.id)).toHaveLength(0);
    });
  });
}

describeRepositoryContract(memoryAdapter);
describeRepositoryContract(sqliteAdapter);
describeRepositoryContract(ipcAdapter);
describeRepositoryContract(nativeBridgeAdapter);

describe('legacy timestamp migration', () => {
  it('normalises SQLite datetime values to ISO-8601', () => {
    const db = new DatabaseSync(':memory:');
    applyMigrations(
      db,
      MIGRATIONS.filter((migration) => migration.version <= 2),
    );
    db.prepare("UPDATE profile SET created_at = '2026-01-02 03:04:05' WHERE id = 1").run();
    applyMigrations(db, MIGRATIONS);

    const row = db.prepare('SELECT created_at FROM profile WHERE id = 1').get() as
      { created_at: string } | undefined;
    expect(row?.created_at).toBe('2026-01-02T03:04:05.000Z');
    db.close();
  });
});

describe('library status migration', () => {
  it('moves the watchlist into the library and backfills shelves from progress', () => {
    const db = new DatabaseSync(':memory:');
    applyMigrations(
      db,
      MIGRATIONS.filter((migration) => migration.version <= 3),
    );
    const insertItem = db.prepare(
      `INSERT INTO watchlist (profile_id, media_type, tmdb_id, title, added_at)
       VALUES (1, ?, ?, ?, '2026-01-02T03:04:05.000Z')`,
    );
    insertItem.run('movie', 550, 'Finished film');
    insertItem.run('movie', 680, 'Started film');
    insertItem.run('tv', 1399, 'Started show');
    insertItem.run('tv', 1400, 'Planned show');

    const insertProgress = db.prepare(
      `INSERT INTO progress
         (profile_id, media_type, tmdb_id, season, episode,
          position_seconds, duration_seconds, updated_at)
       VALUES (1, ?, ?, 0, 0, ?, ?, '2026-01-03T04:05:06.000Z')`,
    );
    insertProgress.run('movie', 550, 600, 600);
    insertProgress.run('movie', 680, 120, 600);
    insertProgress.run('tv', 1399, 120, 600);

    applyMigrations(db, MIGRATIONS);

    const rows = db
      .prepare('SELECT tmdb_id, status, status_source FROM library ORDER BY tmdb_id')
      .all() as unknown as { tmdb_id: number; status: string; status_source: string }[];
    expect(rows).toEqual([
      { tmdb_id: 550, status: 'completed', status_source: 'auto' },
      { tmdb_id: 680, status: 'watching', status_source: 'auto' },
      { tmdb_id: 1399, status: 'watching', status_source: 'auto' },
      { tmdb_id: 1400, status: 'planned', status_source: 'user' },
    ]);
    db.close();
  });
});

describe('repository command handler', () => {
  it('accepts a well-formed command', async () => {
    const repository = new MemoryRepository();
    await expect(
      invokeRepository(repository, { method: 'settings.get', args: ['theme'] }),
    ).resolves.toBeNull();
  });

  it('rejects unknown methods and malformed arguments with invalid_input', async () => {
    const repository = new MemoryRepository();
    const invalid: unknown[] = [
      { method: 'profiles.get', args: [1] },
      { method: 'library.remove', args: [1, 'movie'] },
      {
        method: 'ratings.set',
        args: [{ profileId: 1, mediaType: 'movie', tmdbId: 1, value: 2 }],
      },
      { method: 'settings.get' },
    ];

    for (const payload of invalid) {
      await expect(invokeRepository(repository, payload)).rejects.toMatchObject({
        code: 'invalid_input',
      });
    }
  });
});
