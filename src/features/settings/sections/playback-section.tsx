import { QUALITY_OPTIONS, type Settings } from '@/lib/settings/schema';
import { useSettings } from '@/lib/settings/use-settings';
import { SERVER_OPTIONS, serverSlot } from '@/lib/playback/server-labels';
import { strings } from '@/lib/strings';
import { SettingsSelectRow, SettingsToggleRow } from '../settings-controls';
import { SettingsGroup, SettingsSection } from '../settings-layout';
import { useSettingsChange } from '../use-settings-change';

export function PlaybackSection(): React.JSX.Element {
  const { settings } = useSettings();
  const change = useSettingsChange();

  return (
    <SettingsSection
      id="playback"
      title={strings.settings.nav.playback}
      description={strings.settings.sectionDescriptions.playback}
    >
      <SettingsGroup title={strings.settings.groups.playback}>
        <SettingsToggleRow
          label={strings.settings.autoplayNext}
          hint={strings.settings.autoplayNextHint}
          checked={settings.autoplayNext}
          onChange={(value) => change('autoplayNext', value)}
        />
        <SettingsToggleRow
          label={strings.settings.autoplayPreviews}
          hint={strings.settings.autoplayPreviewsHint}
          checked={settings.autoplayPreviews}
          onChange={(value) => change('autoplayPreviews', value)}
        />
        <SettingsToggleRow
          label={strings.settings.muteWhenUnfocused}
          hint={strings.settings.muteWhenUnfocusedHint}
          checked={settings.muteWhenUnfocused}
          onChange={(value) => change('muteWhenUnfocused', value)}
        />
      </SettingsGroup>

      <SettingsGroup title={strings.settings.groups.source}>
        <SettingsSelectRow
          label={strings.settings.preferredServer}
          hint={strings.settings.preferredServerHint}
          value={serverSlot(settings.preferredServer)}
          options={SERVER_OPTIONS.map((option) => [option.id, option.label] as const)}
          onChange={(value) => change('preferredServer', value)}
        />
        <SettingsSelectRow
          label={strings.settings.preferredQuality}
          hint={strings.settings.preferredQualityHint}
          value={settings.preferredQuality}
          options={QUALITY_OPTIONS}
          onChange={(value) => change('preferredQuality', value as Settings['preferredQuality'])}
        />
        <SettingsSelectRow
          label={strings.settings.volumeBoost}
          hint={strings.settings.volumeBoostHint}
          value={String(settings.playerVolumeBoost)}
          options={Object.entries(strings.settings.volumeBoostOptions)}
          onChange={(value) => change('playerVolumeBoost', Number(value))}
        />
      </SettingsGroup>
    </SettingsSection>
  );
}
