import type { SecretsAdapter, SecretKey } from '../types';

const PREFIX = 'vela.dev.secret.';
let warned = false;

function warnOnce(): void {
  if (warned) return;
  warned = true;
  // Browser preview only: these values are NOT in the OS keychain.
  console.warn('[Vela] Browser preview: secrets are stored in localStorage and are insecure.');
}

export class WebSecrets implements SecretsAdapter {
  async get(key: SecretKey): Promise<string | null> {
    warnOnce();
    return localStorage.getItem(PREFIX + key);
  }

  async exists(key: SecretKey): Promise<boolean> {
    warnOnce();
    return localStorage.getItem(PREFIX + key) !== null;
  }

  async set(key: SecretKey, value: string): Promise<void> {
    warnOnce();
    localStorage.setItem(PREFIX + key, value);
  }

  async delete(key: SecretKey): Promise<void> {
    warnOnce();
    localStorage.removeItem(PREFIX + key);
  }
}
