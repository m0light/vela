import { countryDisplayName } from '@/lib/i18n';
import { APP_LANGUAGES, COUNTRIES, LANGUAGES } from '@/lib/settings/schema';
import { useSettings } from '@/lib/settings/use-settings';
import { strings } from '@/lib/strings';
import { SettingsSelectRow, SettingsToggleRow } from '../settings-controls';
import { SettingsGroup, SettingsSection } from '../settings-layout';
import { useSettingsChange } from '../use-settings-change';

export function RegionSection(): React.JSX.Element {
  const { settings } = useSettings();
  const change = useSettingsChange();
  const countries = COUNTRIES.map(
    ([code, fallback]) => [code, countryDisplayName(code, fallback)] as const,
  );

  return (
    <SettingsSection
      id="region"
      title={strings.settings.nav.region}
      description={strings.settings.sectionDescriptions.region}
    >
      <SettingsGroup title={strings.settings.groups.region}>
        <SettingsSelectRow
          label={strings.settings.appLanguage}
          hint={strings.settings.appLanguageHint}
          value={settings.appLanguage}
          options={APP_LANGUAGES}
          onChange={(value) => change('appLanguage', value as typeof settings.appLanguage)}
        />
        <SettingsSelectRow
          label={strings.settings.language}
          hint={strings.settings.languageHint}
          value={settings.language}
          options={LANGUAGES}
          onChange={(value) => change('language', value as typeof settings.language)}
        />
        <SettingsSelectRow
          label={strings.settings.country}
          value={settings.country}
          options={countries}
          onChange={(value) => change('country', value)}
        />
      </SettingsGroup>

      <SettingsGroup title={strings.settings.groups.content}>
        <SettingsToggleRow
          label={strings.settings.includeAdult}
          hint={strings.settings.includeAdultHint}
          checked={settings.includeAdult}
          onChange={(value) => change('includeAdult', value)}
        />
      </SettingsGroup>
    </SettingsSection>
  );
}
