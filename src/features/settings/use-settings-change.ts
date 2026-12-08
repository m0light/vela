import { setActiveLanguage } from '@/lib/i18n';
import type { Settings } from '@/lib/settings/schema';
import { useSettings } from '@/lib/settings/use-settings';

/** Typed helper shared by every settings section. */
export function useSettingsChange(): <K extends keyof Settings>(
  key: K,
  value: Settings[K],
) => void {
  const { update } = useSettings();
  return <K extends keyof Settings>(key: K, value: Settings[K]): void => {
    // Make the dictionary current before the next render reads it.
    if (key === 'appLanguage' && (value === 'en' || value === 'ar')) {
      setActiveLanguage(value);
    }
    update({ [key]: value });
  };
}
