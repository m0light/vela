import { Check, LoaderCircle, TriangleAlert } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { PageHeader } from '@/components/ui';
import { useSettings } from '@/lib/settings/use-settings';
import { strings } from '@/lib/strings';
import { cn } from '@/lib/utils/cn';
import { AppearanceSection } from './sections/appearance-section';
import { DeviceSection } from './sections/device-section';
import { PlaybackSection } from './sections/playback-section';
import { ProfilesSection } from './sections/profiles-section';
import { RegionSection } from './sections/region-section';
import { ServicesSection } from './sections/services-section';
import { SubtitlesSection } from './sections/subtitles-section';
import {
  resolveSettingsSection,
  settingsSectionLabel,
  SettingsNav,
  type SettingsSectionId,
} from './settings-nav';

const SECTION_COMPONENTS: Record<SettingsSectionId, () => React.JSX.Element> = {
  playback: PlaybackSection,
  subtitles: SubtitlesSection,
  appearance: AppearanceSection,
  region: RegionSection,
  services: ServicesSection,
  profiles: ProfilesSection,
  device: DeviceSection,
};

function SaveStatus({
  isLoading,
  isSaving,
  hasError,
}: {
  isLoading: boolean;
  isSaving: boolean;
  hasError: boolean;
}): React.JSX.Element {
  const busy = isLoading || isSaving;
  const label = hasError
    ? strings.settings.saveFailed
    : isSaving
      ? strings.states.saving
      : isLoading
        ? strings.states.loading
        : strings.settings.savedIndicator;

  return (
    <p
      role="status"
      aria-live="polite"
      className={cn(
        'inline-flex items-center gap-2 text-caption',
        hasError ? 'text-danger' : 'text-muted',
      )}
    >
      {hasError ? (
        <TriangleAlert size={14} aria-hidden="true" className="shrink-0" />
      ) : busy ? (
        <LoaderCircle size={14} aria-hidden="true" className="shrink-0 animate-spin" />
      ) : (
        <Check size={14} aria-hidden="true" className="shrink-0 text-success" />
      )}
      {label}
    </p>
  );
}

/**
 * Sidebar plus panel, the settings shape from the reference: a short section
 * list on the left, one focused workspace on the right. Only the selected
 * section is mounted, so each panel can own its local form state without any
 * section leaking into the next one.
 */
export function SettingsScreen(): React.JSX.Element {
  const { isLoading, isSaving, error, saveError } = useSettings();
  const [params] = useSearchParams();
  const active = resolveSettingsSection(params.get('tab'));
  const ActiveSection = SECTION_COMPONENTS[active];
  const announced = strings.settings.sectionAnnouncement.replace(
    '{section}',
    settingsSectionLabel(active),
  );
  const failure = saveError ? strings.settings.saveFailed : error ? strings.states.errorBody : null;

  return (
    <div className="mx-auto w-full max-w-settings" aria-busy={isLoading || isSaving}>
      <PageHeader
        title={strings.settings.title}
        description={strings.settings.description}
        actions={
          <SaveStatus isLoading={isLoading} isSaving={isSaving} hasError={saveError !== null} />
        }
      />

      {failure ? (
        <div
          role="alert"
          className="mb-6 flex items-start gap-2 border-y border-danger/25 bg-danger/5 px-4 py-3 text-small text-danger"
        >
          <TriangleAlert size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
          <p>{failure}</p>
        </div>
      ) : null}

      <p className="sr-only" aria-live="polite">
        {announced}
      </p>

      <div className="flex flex-col gap-8 lg:grid lg:grid-cols-[minmax(0,13rem)_minmax(0,1fr)] lg:items-start lg:gap-12 xl:grid-cols-[minmax(0,14rem)_minmax(0,1fr)] xl:gap-16">
        <div className="lg:sticky lg:top-20">
          <SettingsNav active={active} />
        </div>

        <div className="min-w-0">
          <div key={active} className="section-enter">
            <ActiveSection />
          </div>
        </div>
      </div>
    </div>
  );
}
