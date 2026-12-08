import { z } from 'zod';
import type { AppLanguage } from '@/lib/i18n';
import { PLAYER_DISPLAY_MODES } from '@/lib/playback/display-mode';
import { LANE_SETTING_KEYS, type NativeServerSetting } from '@/lib/playback/provider-declarations';
import {
  SUBTITLE_BACKGROUND_IDS,
  SUBTITLE_COLOR_PATTERN,
  SUBTITLE_DEFAULT_BACKGROUND,
  SUBTITLE_DEFAULT_COLOR,
  SUBTITLE_DEFAULT_POSITION,
  SUBTITLE_DEFAULT_SIZE,
  SUBTITLE_FONT_FAMILY_IDS,
  SUBTITLE_POSITION_IDS,
  SUBTITLE_SIZE_IDS,
} from '@/lib/subtitles/appearance';

export const COUNTRIES = [
  ['US', 'United States'],
  ['GB', 'United Kingdom'],
  ['DE', 'Germany'],
  ['FR', 'France'],
  ['ES', 'Spain'],
  ['IT', 'Italy'],
  ['CA', 'Canada'],
  ['AU', 'Australia'],
  ['JP', 'Japan'],
  ['BR', 'Brazil'],
  ['NL', 'Netherlands'],
  ['SE', 'Sweden'],
  ['SA', 'Saudi Arabia'],
  ['AE', 'United Arab Emirates'],
  ['EG', 'Egypt'],
  ['MA', 'Morocco'],
] as const;

/** Interface languages. Labels stay in their own language on purpose. */
export const APP_LANGUAGES = [
  ['en', 'English'],
  ['ar', 'العربية'],
] as const satisfies readonly (readonly [AppLanguage, string])[];

/** TMDB metadata languages exposed in Settings. */
export const LANGUAGES = [
  ['en-US', 'English'],
  ['ar', 'العربية'],
] as const;

export type MetadataLanguage = (typeof LANGUAGES)[number][0];

export const QUALITY_OPTIONS = [
  ['auto', 'Auto'],
  ['1080p', '1080p'],
  ['720p', '720p'],
  ['480p', '480p'],
] as const;

export const START_PAGES = [
  ['/', 'Home'],
  ['/movies', 'Movies'],
  ['/tv', 'Series'],
  ['/anime', 'Anime'],
  ['/free', 'Samples'],
] as const;

export const THEMES = [
  ['light', 'Light'],
  ['dark', 'Dark'],
  ['system', 'System'],
] as const;

/**
 * Lane slots come from the provider declaration, so retiring a provider drops
 * its stored setting instead of leaving an unreachable field behind.
 */
type LaneSettingShape = { [K in NativeServerSetting]: z.ZodType<string> };

// `Object.fromEntries` cannot express the mapped key type; the provider parity
// test proves every declared slot exists and no stale slot remains.
const LANE_SETTINGS = Object.fromEntries(
  LANE_SETTING_KEYS.map((key) => [key, z.string().default('auto')]),
) as unknown as LaneSettingShape;

export const settingsSchema = z.object({
  country: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .default('US'),
  appLanguage: z.enum(['en', 'ar']).default('en'),
  language: z.enum(['en-US', 'ar']).default('en-US'),
  theme: z.enum(['light', 'dark', 'system']).default('dark'),
  reduceMotion: z.boolean().default(false),
  startPage: z.string().default('/'),
  preferredQuality: z.enum(['auto', '1080p', '720p', '480p']).default('auto'),
  preferredServer: z.string().default('auto'),
  ...LANE_SETTINGS,
  autoplayNext: z.boolean().default(true),
  autoplayPreviews: z.boolean().default(false),
  /** Opt-in for titles TMDB marks as adult. Kids profiles always exclude them. */
  includeAdult: z.boolean().default(false),
  /** Native player preferences, restored whenever playback starts. */
  playerVolume: z.number().min(0).max(1).default(1),
  playerMuted: z.boolean().default(false),
  playerRate: z.number().min(0.25).max(4).default(1),
  /** `auto` or the height of the last manually selected HLS level. */
  playerQuality: z.union([z.literal('auto'), z.number().int().positive()]).default('auto'),
  /** Fit, stretch or crop the video into the player surface. */
  playerDisplayMode: z.enum(PLAYER_DISPLAY_MODES).default('fit'),
  playerVolumeBoost: z.number().min(1).max(2).default(1),
  /** Subtitle appearance presets; the overlay turns them into screen-relative CSS. */
  subtitleSize: z.enum(SUBTITLE_SIZE_IDS).default(SUBTITLE_DEFAULT_SIZE),
  subtitleFontFamily: z.enum(SUBTITLE_FONT_FAMILY_IDS).default('system'),
  subtitleColor: z.string().regex(SUBTITLE_COLOR_PATTERN).default(SUBTITLE_DEFAULT_COLOR),
  subtitlePosition: z.enum(SUBTITLE_POSITION_IDS).default(SUBTITLE_DEFAULT_POSITION),
  subtitleBackground: z.enum(SUBTITLE_BACKGROUND_IDS).default(SUBTITLE_DEFAULT_BACKGROUND),
  muteWhenUnfocused: z.boolean().default(false),
  onboardingComplete: z.boolean().default(false),
  jellyfin: z
    .object({
      baseUrl: z.string().nullable().default(null),
      userId: z.string().nullable().default(null),
      serverName: z.string().nullable().default(null),
      syncProgress: z.boolean().default(true),
    })
    .default({ baseUrl: null, userId: null, serverName: null, syncProgress: true }),
});

export type Settings = z.infer<typeof settingsSchema>;
export type SettingsKey = keyof Settings;
export type JellyfinSettings = Settings['jellyfin'];

export const DEFAULT_SETTINGS: Settings = settingsSchema.parse({});

/** Best-effort locale detection; never throws. */
export function detectLocale(): Pick<Settings, 'country' | 'language' | 'appLanguage'> {
  if (typeof navigator === 'undefined') {
    return { country: 'US', language: 'en-US', appLanguage: 'en' };
  }
  const preferred = navigator.languages?.[0] ?? navigator.language ?? 'en-US';
  const parts = preferred.replace('_', '-').split('-');
  const primary = parts[0]?.toLowerCase() ?? 'en';
  const region = parts[1]?.toUpperCase();
  const appLanguage: AppLanguage = primary === 'ar' ? 'ar' : 'en';
  const fallbackCountry = primary === 'ar' ? 'SA' : 'US';
  const country = region && COUNTRIES.some(([code]) => code === region) ? region : fallbackCountry;
  return { country, language: appLanguage === 'ar' ? 'ar' : 'en-US', appLanguage };
}

export type SettingsPatch = Partial<Omit<Settings, 'jellyfin'>> & {
  jellyfin?: Partial<JellyfinSettings>;
};

export function mergeSettings(base: Settings, patch: SettingsPatch): Settings {
  return settingsSchema.parse({
    ...base,
    ...patch,
    jellyfin: patch.jellyfin ? { ...base.jellyfin, ...patch.jellyfin } : base.jellyfin,
  });
}
