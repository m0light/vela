import { describe, expect, it } from 'vitest';
import type { SecretKey } from '../types';
import type { VelaNativeBridge } from './bridge';
import { NativeSecrets } from './secrets';

/**
 * The Android plugin omits a null `value` from the bridge payload, so a
 * missing secret arrives as `{}`. Treating that as a string used to throw and
 * took the whole secret-status query down with it.
 */
function bridgeWith(values: Record<string, string>): VelaNativeBridge {
  return {
    async secretsGet({ key }: { key: SecretKey }) {
      const value = values[key];
      return value === undefined ? {} : { value };
    },
    async secretsSet({ key, value }: { key: SecretKey; value: string }) {
      values[key] = value;
    },
    async secretsDelete({ key }: { key: SecretKey }) {
      delete values[key];
    },
  } as unknown as VelaNativeBridge;
}

describe('NativeSecrets', () => {
  it('normalises a missing secret to null', async () => {
    const secrets = new NativeSecrets(bridgeWith({}));
    await expect(secrets.get('JellyfinToken')).resolves.toBeNull();
    await expect(secrets.exists('JellyfinToken')).resolves.toBe(false);
  });

  it('reads and reports a stored secret', async () => {
    const secrets = new NativeSecrets(bridgeWith({ TmdbApiKey: '0123456789abcdef0123456789abcdef' }));
    await expect(secrets.exists('TmdbApiKey')).resolves.toBe(true);
    await expect(secrets.get('TmdbApiKey')).resolves.toBe('0123456789abcdef0123456789abcdef');
  });

  it('round-trips a secret through set and delete', async () => {
    const secrets = new NativeSecrets(bridgeWith({}));
    await secrets.set('OpenSubtitlesApiKey', 'abc123');
    await expect(secrets.exists('OpenSubtitlesApiKey')).resolves.toBe(true);
    await secrets.delete('OpenSubtitlesApiKey');
    await expect(secrets.exists('OpenSubtitlesApiKey')).resolves.toBe(false);
  });
});
