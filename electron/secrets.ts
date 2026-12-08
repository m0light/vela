import { app, safeStorage } from 'electron';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { errors } from './errors';
import { log } from './log';

/** Only these fixed keys may be used. The renderer can never choose a name. */
export const SECRET_KEYS = [
  'TmdbApiKey',
  'JellyfinToken',
  'OpenSubtitlesApiKey',
  'OpenSubtitlesUsername',
  'OpenSubtitlesPassword',
  'WyzieApiKey',
] as const;
export type SecretKey = (typeof SECRET_KEYS)[number];

export function isSecretKey(value: unknown): value is SecretKey {
  return typeof value === 'string' && (SECRET_KEYS as readonly string[]).includes(value);
}

type Store = Partial<Record<SecretKey, string>>;

function storePath(): string {
  return join(app.getPath('userData'), 'secrets.json');
}

function readStore(): Store {
  const path = storePath();
  if (!existsSync(path)) return {};
  try {
    const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'));
    if (typeof parsed !== 'object' || parsed === null) return {};

    // Drop keys that no longer belong to the app (for example, subtitle
    // provider credentials from the removed subtitle pipeline).
    const raw = parsed as Record<string, unknown>;
    const store: Store = {};
    for (const key of SECRET_KEYS) {
      if (typeof raw[key] === 'string') store[key] = raw[key];
    }
    if (Object.keys(raw).length !== Object.keys(store).length) writeStore(store);
    return store;
  } catch {
    log.warn('secrets file was unreadable; treating as empty');
    return {};
  }
}

function writeStore(store: Store): void {
  const path = storePath();
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(store), { encoding: 'utf8', mode: 0o600 });
}

function requireEncryption(): void {
  if (!safeStorage.isEncryptionAvailable()) {
    throw errors.unavailable('The system keychain is unavailable');
  }
}

export function readSecret(key: SecretKey): string | null {
  const encrypted = readStore()[key];
  if (!encrypted) return null;
  try {
    requireEncryption();
    return safeStorage.decryptString(Buffer.from(encrypted, 'base64'));
  } catch {
    throw errors.unavailable('The secret could not be read');
  }
}

export function secretExists(key: SecretKey): boolean {
  return Boolean(readStore()[key]);
}

export function writeSecret(key: SecretKey, value: string): void {
  if (!value) throw errors.invalidInput('Secret value must not be empty');
  requireEncryption();
  const store = readStore();
  store[key] = safeStorage.encryptString(value).toString('base64');
  writeStore(store);
}

export function deleteSecret(key: SecretKey): void {
  const store = readStore();
  if (!(key in store)) return;
  delete store[key];
  writeStore(store);
}
