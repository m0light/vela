import initialSchema from '../../../migrations/0001_init.sql?raw';
import defaultProfile from '../../../migrations/0002_default_profile.sql?raw';
import isoTimestamps from '../../../migrations/0003_iso_timestamps.sql?raw';
import libraryStatus from '../../../migrations/0004_library_status.sql?raw';
import subtitleSync from '../../../migrations/0005_subtitle_sync.sql?raw';
import { splitSqlStatements, type SqlExecutor } from './sql';

export interface Migration {
  version: number;
  description: string;
  sql: string;
}

/**
 * The renderer copy of the migration registry. Electron inlines the same files
 * through esbuild's text loader; Vite ships them to the mobile WebView with
 * `?raw`. Keeping one numbered history means an Android database and a desktop
 * database always describe the same schema.
 */
export const MOBILE_MIGRATIONS: readonly Migration[] = [
  { version: 1, description: 'create initial schema', sql: initialSchema },
  { version: 2, description: 'insert default profile', sql: defaultProfile },
  { version: 3, description: 'normalise timestamps to ISO-8601', sql: isoTimestamps },
  { version: 4, description: 'turn the watchlist into a status-aware library', sql: libraryStatus },
  { version: 5, description: 'remember subtitle sync profiles and cached cues', sql: subtitleSync },
];

/**
 * Applies pending migrations in order through the shared executor. Native
 * bridges receive one statement at a time; comments never reach SQLite.
 */
export async function applyMigrations(
  db: SqlExecutor,
  migrations: readonly Migration[] = MOBILE_MIGRATIONS,
  onApply?: ((migration: Migration) => void) | undefined,
): Promise<void> {
  const row = (await db.get('PRAGMA user_version')) as { user_version?: number } | null;
  let version = Number(row?.user_version ?? 0);

  for (const migration of migrations) {
    if (migration.version <= version) continue;
    const statements = splitSqlStatements(migration.sql);
    await db.exec('BEGIN');
    try {
      for (const statement of statements) {
        await db.run(statement);
      }
      await db.exec(`PRAGMA user_version = ${migration.version}`);
      await db.exec('COMMIT');
    } catch (error) {
      await db.exec('ROLLBACK');
      throw error;
    }
    version = migration.version;
    onApply?.(migration);
  }
}
