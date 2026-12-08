import { DatabaseSync } from 'node:sqlite';
import { app } from 'electron';
import { join } from 'node:path';
import { log } from './log';
import { configureDatabase } from './connection';
import { applyMigrations } from './migrate';
import { MIGRATIONS } from './migrations';
import { SqliteRepository } from './repository';

/**
 * SQLite lives in the main process beside its repository implementation. The
 * renderer reaches it through typed repository commands (`db:invoke`), never
 * through raw SQL.
 *
 * `node:sqlite` ships with Electron's bundled Node, so there is no native
 * module to rebuild on every Electron upgrade.
 */

let database: DatabaseSync | null = null;
let repository: SqliteRepository | null = null;

export function databasePath(): string {
  return join(app.getPath('userData'), 'vela.db');
}

export function openDatabase(): void {
  if (database) return;

  const path = databasePath();
  database = new DatabaseSync(path);
  configureDatabase(database);
  applyMigrations(database, MIGRATIONS, (migration) => {
    log.debug('applied migration', migration.version, migration.description);
  });
  repository = new SqliteRepository(database);
  log.info('database ready', path);
}

export function getRepository(): SqliteRepository {
  if (!repository) throw new Error('The database is not open yet');
  return repository;
}

export function closeDatabase(): void {
  repository = null;
  database?.close();
  database = null;
}
