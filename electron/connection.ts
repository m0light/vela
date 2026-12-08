import type { DatabaseSync } from 'node:sqlite';

/**
 * Connection settings shared by the app and the repository contract suite.
 * Both pragmas must run on the live connection; WAL cannot be enabled inside
 * the migration transaction.
 */
export function configureDatabase(db: DatabaseSync): void {
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA foreign_keys = ON');
}
