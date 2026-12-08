import type { SecretsAdapter, SecretKey } from '../types';
import { electronIpc } from './ipc';

export class ElectronSecrets implements SecretsAdapter {
  get(key: SecretKey): Promise<string | null> {
    return electronIpc<string | null>('secret:get', { key });
  }

  exists(key: SecretKey): Promise<boolean> {
    return electronIpc<boolean>('secret:exists', { key });
  }

  async set(key: SecretKey, value: string): Promise<void> {
    await electronIpc<null>('secret:set', { key, value });
  }

  async delete(key: SecretKey): Promise<void> {
    await electronIpc<null>('secret:delete', { key });
  }
}
