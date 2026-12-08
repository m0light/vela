import type { DatabaseSync } from 'node:sqlite';
import { repositoryCommandSchema, type RepositoryCommand } from '../src/lib/db/commands';
import { createSqlRepository, type SqlExecutor, type SqlValue } from '../src/lib/db/sql';
import type { Repository } from '../src/lib/db/types';
import { errors } from './errors';

/**
 * Desktop implementation of Repository. The SQL itself lives in
 * `src/lib/db/sql.ts` so the mobile bridge executes the exact same statements;
 * this file only adapts `node:sqlite` to the shared async executor.
 */

function createSynchronousExecutor(db: DatabaseSync): SqlExecutor {
  return {
    all: async (sql: string, params: readonly SqlValue[] = []): Promise<unknown[]> =>
      db.prepare(sql).all(...params) as unknown[],
    get: async (sql: string, params: readonly SqlValue[] = []): Promise<unknown | null> =>
      (db.prepare(sql).get(...params) as unknown) ?? null,
    run: async (sql: string, params: readonly SqlValue[] = []) => {
      const result = db.prepare(sql).run(...params);
      return {
        changes: Number(result.changes),
        lastInsertId: Number(result.lastInsertRowid),
      };
    },
    exec: async (sql: string): Promise<void> => {
      db.exec(sql);
    },
  };
}

export class SqliteRepository implements Repository {
  readonly profiles: Repository['profiles'];
  readonly settings: Repository['settings'];
  readonly library: Repository['library'];
  readonly ratings: Repository['ratings'];
  readonly progress: Repository['progress'];
  readonly history: Repository['history'];
  readonly metadataCache: Repository['metadataCache'];
  readonly subtitles: Repository['subtitles'];

  constructor(db: DatabaseSync) {
    const repository = createSqlRepository(createSynchronousExecutor(db));
    this.profiles = repository.profiles;
    this.settings = repository.settings;
    this.library = repository.library;
    this.ratings = repository.ratings;
    this.progress = repository.progress;
    this.history = repository.history;
    this.metadataCache = repository.metadataCache;
    this.subtitles = repository.subtitles;
  }
}

function assertNever(value: never): never {
  throw new Error(`Unhandled repository command: ${JSON.stringify(value)}`);
}

/**
 * Validates an untrusted payload, then dispatches it to the repository. This
 * is the whole main-process handler for `db:invoke`, kept free of Electron so
 * the contract suite can exercise the same path.
 */
export async function invokeRepository(repository: Repository, payload: unknown): Promise<unknown> {
  const parsed = repositoryCommandSchema.safeParse(payload);
  if (!parsed.success) throw errors.invalidInput('Invalid database command');
  return dispatchRepository(repository, parsed.data);
}

/**
 * Maps a validated wire command to one Repository call. The switch is
 * exhaustive, so a new command fails type-checking until it is dispatched.
 */
export async function dispatchRepository(
  repository: Repository,
  command: RepositoryCommand,
): Promise<unknown> {
  switch (command.method) {
    case 'profiles.list':
      return repository.profiles.list();
    case 'profiles.create':
      return repository.profiles.create(command.args[0]);
    case 'profiles.update':
      return repository.profiles.update(command.args[0], command.args[1]);
    case 'profiles.remove':
      return repository.profiles.remove(command.args[0]);

    case 'settings.get':
      return repository.settings.get(command.args[0]);
    case 'settings.getAll':
      return repository.settings.getAll();
    case 'settings.set':
      return repository.settings.set(command.args[0], command.args[1]);
    case 'settings.setMany':
      return repository.settings.setMany(command.args[0]);

    case 'library.list':
      return repository.library.list(command.args[0]);
    case 'library.add':
      return repository.library.add(command.args[0]);
    case 'library.setStatus':
      return repository.library.setStatus(command.args[0]);
    case 'library.remove':
      return repository.library.remove(command.args[0], command.args[1], command.args[2]);

    case 'ratings.list':
      return repository.ratings.list(command.args[0]);
    case 'ratings.get':
      return repository.ratings.get(command.args[0], command.args[1], command.args[2]);
    case 'ratings.set':
      return repository.ratings.set(command.args[0]);
    case 'ratings.remove':
      return repository.ratings.remove(command.args[0], command.args[1], command.args[2]);

    case 'progress.list':
      return repository.progress.list(command.args[0]);
    case 'progress.upsert':
      return repository.progress.upsert(command.args[0]);
    case 'progress.remove':
      return repository.progress.remove(
        command.args[0],
        command.args[1],
        command.args[2],
        command.args[3],
        command.args[4],
      );

    case 'history.list':
      return repository.history.list(command.args[0], command.args[1]);
    case 'history.add':
      return repository.history.add(command.args[0]);
    case 'history.clear':
      return repository.history.clear(command.args[0]);

    case 'metadataCache.get':
      return repository.metadataCache.get(command.args[0]);
    case 'metadataCache.set':
      return repository.metadataCache.set(command.args[0], command.args[1], command.args[2]);
    case 'metadataCache.clearAll':
      return repository.metadataCache.clearAll();

    case 'subtitles.getPreference':
      return repository.subtitles.getPreference(command.args[0], command.args[1]);
    case 'subtitles.setPreference':
      return repository.subtitles.setPreference(command.args[0], command.args[1], command.args[2]);
    case 'subtitles.listSync':
      return repository.subtitles.listSync(command.args[0], command.args[1]);
    case 'subtitles.setSync':
      return repository.subtitles.setSync(
        command.args[0],
        command.args[1],
        command.args[2],
        command.args[3],
      );
    case 'subtitles.getCachedTrack':
      return repository.subtitles.getCachedTrack(command.args[0]);
    case 'subtitles.putCachedTrack':
      return repository.subtitles.putCachedTrack(command.args[0]);

    default:
      return assertNever(command);
  }
}
