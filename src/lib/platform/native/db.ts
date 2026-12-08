import { applyMigrations, MOBILE_MIGRATIONS } from '@/lib/db/migrations';
import { createSqlRepository, splitSqlStatements, type SqlExecutor } from '@/lib/db/sql';
import type { Repository } from '@/lib/db/types';
import type { VelaNativeBridge } from './bridge';

/**
 * The mobile repository. SQL never leaves the app: the bridge is an in-process
 * Capacitor plugin, not a remote service. The shared executor keeps Android,
 * iOS and Electron on one schema and one set of statements.
 */
export async function openNativeRepository(
  bridge: VelaNativeBridge,
  name = 'vela.db',
): Promise<Repository> {
  await bridge.dbOpen({ name });

  const executor: SqlExecutor = {
    all: async (sql: string, params = []) => {
      const result = await bridge.dbQuery({ sql, params: [...params] });
      return result.rows;
    },
    get: async (sql: string, params = []) => {
      const result = await bridge.dbQuery({ sql, params: [...params] });
      return result.rows[0] ?? null;
    },
    run: async (sql: string, params = []) => {
      const result = await bridge.dbExecute({ sql, params: [...params] });
      return { changes: result.changes, lastInsertId: result.lastInsertId };
    },
    exec: async (sql: string): Promise<void> => {
      for (const statement of splitSqlStatements(sql)) {
        await bridge.dbExecute({ sql: statement, params: [] });
      }
    },
  };

  await applyMigrations(executor, MOBILE_MIGRATIONS);
  return createSqlRepository(executor);
}
