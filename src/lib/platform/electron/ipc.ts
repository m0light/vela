import { normalizeCmdError } from '@/lib/errors';

/**
 * Every renderer→main call goes through the single preload channel. The
 * protocol returns errors as data so a rejected promise never loses the
 * `code` the UI maps onto copy.
 */
export async function electronIpc<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  const bridge = window.vela;
  if (!bridge) throw new Error('The desktop bridge is unavailable');

  const result = await bridge.invoke(command, args);
  if (result.ok) return result.value as T;
  throw normalizeCmdError(result.error);
}
