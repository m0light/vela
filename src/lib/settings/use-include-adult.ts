import { useProfile } from '@/lib/profile/provider';
import { useSettings } from './use-settings';

/**
 * Adult metadata is opt-in and never surfaced for a kids profile, even when
 * the device-wide setting is on.
 */
export function useIncludeAdult(): boolean {
  const { settings } = useSettings();
  const { activeProfile } = useProfile();
  return settings.includeAdult && activeProfile?.isKids !== true;
}
