import type { SecretKey, SecretsAdapter } from '../types';
import type { VelaNativeBridge } from './bridge';

/** Android Keystore-backed secrets; the native side owns the fixed allowlist. */
export class NativeSecrets implements SecretsAdapter {
  constructor(private readonly bridge: VelaNativeBridge) {}

  async get(key: SecretKey): Promise<string | null> {
    const result = await this.bridge.secretsGet({ key });
    // Capacitor omits a null `value` from the JSON payload, so a missing
    // secret arrives as `{}` rather than `{ value: null }`. Normalise it here;
    // otherwise `exists` throws on `undefined.length` and the secret-status
    // query fails, which sends the home catalog into sample mode.
    return result.value ?? null;
  }

  async exists(key: SecretKey): Promise<boolean> {
    const value = await this.get(key);
    return value !== null && value.length > 0;
  }

  async set(key: SecretKey, value: string): Promise<void> {
    await this.bridge.secretsSet({ key, value });
  }

  async delete(key: SecretKey): Promise<void> {
    await this.bridge.secretsDelete({ key });
  }
}
