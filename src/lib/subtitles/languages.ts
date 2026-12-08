/**
 * Vela ships an Arabic-first subtitle preference: Arabic is always searched and
 * selected before English. No other language is auto-selected.
 */
export const SUBTITLE_LANGUAGE_PRIORITY = ['ar', 'en'] as const;

export type PreferredSubtitleLanguage = (typeof SUBTITLE_LANGUAGE_PRIORITY)[number];

const LANGUAGE_ALIASES: Record<string, PreferredSubtitleLanguage> = {
  ar: 'ar',
  ara: 'ar',
  arabic: 'ar',
  en: 'en',
  eng: 'en',
  english: 'en',
};

/** Turns `ar-SA`, `ara`, `Arabic` or `en_GB` into a small stable language code. */
export function normalizeSubtitleLanguage(value: string | null | undefined): string {
  if (!value) return '';
  const raw = value.trim().toLowerCase().replace(/_/g, '-');
  if (!raw) return '';
  const base = raw.split('-')[0] ?? '';
  return LANGUAGE_ALIASES[base] ?? base;
}

export function isPreferredSubtitleLanguage(
  value: string | null | undefined,
): value is PreferredSubtitleLanguage {
  const language = normalizeSubtitleLanguage(value);
  return language === 'ar' || language === 'en';
}

/** Arabic (0) before English (1); every other language comes after. */
export function subtitleLanguageRank(value: string | null | undefined): number {
  const language = normalizeSubtitleLanguage(value);
  const index = SUBTITLE_LANGUAGE_PRIORITY.indexOf(language as PreferredSubtitleLanguage);
  return index === -1 ? SUBTITLE_LANGUAGE_PRIORITY.length : index;
}

/** Stable sort that keeps the original order inside each language. */
export function sortBySubtitleLanguage<T extends { language: string }>(items: readonly T[]): T[] {
  return items
    .map((item, index) => ({ item, index, rank: subtitleLanguageRank(item.language) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((entry) => entry.item);
}
