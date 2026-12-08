import type { DatabaseSync } from 'node:sqlite';

export interface Migration {
  version: number;
  description: string;
  sql: string;
}

/**
 * Applies pending migrations in order. The SQL text is supplied by the caller
 * so this module can also run against an in-memory database in tests without
 * importing Electron or esbuild's text loader.
 */
export function applyMigrations(
  db: DatabaseSync,
  migrations: readonly Migration[],
  onApply?: ((migration: Migration) => void) | undefined,
): void {
  const row = db.prepare('PRAGMA user_version').get() as { user_version?: number } | undefined;
  let version = Number(row?.user_version ?? 0);

  for (const migration of migrations) {
    if (migration.version <= version) continue;
    db.exec('BEGIN');
    try {
      db.exec(migration.sql);
      // SQLite does not accept a bind parameter for PRAGMA, and the value is a
      // literal from this file.
      db.exec(`PRAGMA user_version = ${migration.version}`);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    version = migration.version;
    onApply?.(migration);
  }
}
