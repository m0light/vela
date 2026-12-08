import type { Repository } from '@/lib/db/types';
import { z } from 'zod';
import { DEFAULT_SETTINGS, settingsSchema, type Settings, type SettingsKey } from './schema';

export const SETTINGS_QUERY_KEY = ['settings'] as const;

/** Parse each stored key independently so one corrupt value cannot reset everything. */
export function parseStoredSettings(raw: Record<string, string>): Settings {
  const result: Settings = structuredClone(DEFAULT_SETTINGS);
  for (const key of Object.keys(settingsSchema.shape) as SettingsKey[]) {
    const stored = raw[key];
    if (stored === undefined) continue;
    try {
      const parsed: unknown = JSON.parse(stored);
      const fieldSchema = settingsSchema.shape[key] as unknown as z.ZodType<Settings[SettingsKey]>;
      const validated = fieldSchema.safeParse(parsed);
      if (validated.success) (result as Record<string, unknown>)[key] = validated.data;
    } catch {
      // Ignore corrupt values and keep the default for that key.
    }
  }
  return settingsSchema.parse(result);
}

export async function loadSettings(repository: Repository): Promise<Settings> {
  return parseStoredSettings(await repository.settings.getAll());
}

/** Persist only the supplied keys; nested objects are written as a whole. */
export async function saveSettings(
  repository: Repository,
  patch: Partial<Settings>,
): Promise<void> {
  const values: Record<string, string> = {};
  for (const [key, value] of Object.entries(patch)) values[key] = JSON.stringify(value);
  await repository.settings.setMany(values);
}
