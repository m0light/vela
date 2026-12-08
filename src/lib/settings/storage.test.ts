import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRepository } from '@/lib/db/memory';
import { DEFAULT_SETTINGS, detectLocale, mergeSettings } from './schema';
import { loadSettings, parseStoredSettings, saveSettings } from './storage';

describe('parseStoredSettings', () => {
  it('falls back completely when nothing is stored', () => {
    expect(parseStoredSettings({})).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps valid keys and ignores corrupt ones independently', () => {
    const parsed = parseStoredSettings({
      country: '"GB"',
      reduceMotion: 'not-json',
      onboardingComplete: '"yes"',
      preferredQuality: '"720p"',
    });
    expect(parsed.country).toBe('GB');
    expect(parsed.preferredQuality).toBe('720p');
    expect(parsed.reduceMotion).toBe(false);
    expect(parsed.onboardingComplete).toBe(false);
  });

  it('validates nested jellyfin settings', () => {
    const parsed = parseStoredSettings({
      jellyfin: JSON.stringify({
        ...DEFAULT_SETTINGS.jellyfin,
        baseUrl: 'https://media.example.lan',
        syncProgress: false,
      }),
    });
    expect(parsed.jellyfin.baseUrl).toBe('https://media.example.lan');
    expect(parsed.jellyfin.syncProgress).toBe(false);
    expect(parsed.jellyfin.userId).toBeNull();
  });
});

describe('settings persistence', () => {
  it('writes and reads through the repository', async () => {
    const repo = new MemoryRepository();
    await saveSettings(repo, { country: 'DE', theme: 'light' });
    const loaded = await loadSettings(repo);
    expect(loaded.country).toBe('DE');
    expect(loaded.theme).toBe('light');
  });
});

describe('helpers', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('maps an Arabic browser locale to Arabic interface and metadata', () => {
    vi.stubGlobal('navigator', { languages: ['ar-EG'], language: 'ar-EG' });

    expect(detectLocale()).toEqual({
      country: 'EG',
      language: 'ar',
      appLanguage: 'ar',
    });
  });

  it('merges nested settings without losing sibling keys', () => {
    const merged = mergeSettings(DEFAULT_SETTINGS, {
      jellyfin: { ...DEFAULT_SETTINGS.jellyfin, baseUrl: 'http://localhost:8096' },
    });
    expect(merged.jellyfin.baseUrl).toBe('http://localhost:8096');
    expect(merged.jellyfin.syncProgress).toBe(true);
  });

  it('detects a locale without throwing', () => {
    const detected = detectLocale();
    expect(detected.country).toMatch(/^[A-Z]{2}$/);
    expect(detected.language.length).toBeGreaterThanOrEqual(2);
  });
});
