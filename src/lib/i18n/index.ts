import { stringsAr } from './strings.ar';
import { stringsEn, type AppErrorCode, type Strings } from './strings.en';

export type { AppErrorCode, Strings };

/** Languages the interface itself is translated into. */
export type AppLanguage = 'en' | 'ar';

const DICTIONARIES: Record<AppLanguage, Strings> = {
  en: stringsEn,
  ar: stringsAr,
};

let activeLanguage: AppLanguage = 'en';

/**
 * The app remounts its tree when the language changes, so reading the active
 * dictionary during render is enough. This keeps the existing `strings` import
 * (used across the app) working without threading a context into every file.
 */
export function setActiveLanguage(language: AppLanguage): void {
  activeLanguage = language;
}

export function getAppLanguage(): AppLanguage {
  return activeLanguage;
}

/**
 * Locale for `Intl` formatting. Arabic uses Latin digits to stay consistent
 * with ratings and timestamps that are formatted from raw numbers.
 */
export function appLocale(): string {
  return activeLanguage === 'ar' ? 'ar-u-nu-latn' : 'en-US';
}

export function appLanguageDirection(language: AppLanguage): 'ltr' | 'rtl' {
  return language === 'ar' ? 'rtl' : 'ltr';
}

const regionNames = new Map<string, Intl.DisplayNames>();

/** Localised country name, falling back to the bundled English label. */
export function countryDisplayName(code: string, fallback: string): string {
  try {
    const locale = appLocale();
    let display = regionNames.get(locale);
    if (!display) {
      display = new Intl.DisplayNames([locale], { type: 'region' });
      regionNames.set(locale, display);
    }
    return display.of(code) ?? fallback;
  } catch {
    return fallback;
  }
}

/**
 * A live view over the active dictionary. Nested objects are the real
 * per-language objects, so `Object.keys`, `Object.values` and destructuring
 * keep working.
 */
export const strings: Strings = new Proxy(stringsEn as Strings, {
  get(_target, property) {
    return DICTIONARIES[activeLanguage][property as keyof Strings];
  },
});

export { stringsAr, stringsEn };
