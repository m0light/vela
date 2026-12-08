import {
  Captions,
  Database,
  FileText,
  Server,
  ShieldCheck,
  Star,
  type LucideIcon,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { Badge, type BadgeProps } from '@/components/ui';
import { usePlatform } from '@/lib/platform/provider';
import { useSecretStatus } from '@/lib/settings/use-secret-status';
import { useSettings } from '@/lib/settings/use-settings';
import { strings } from '@/lib/strings';
import { JellyfinForm } from '../jellyfin-form';
import { OpenSubtitlesAccountField } from '../open-subtitles-account';
import { ServiceKeyField } from '../service-key-field';
import { SettingsGroup, SettingsNote, SettingsSection } from '../settings-layout';

interface ServiceStatus {
  variant: NonNullable<BadgeProps['variant']>;
  label: string;
}

function serviceStatus(configured: boolean, builtin = false): ServiceStatus {
  if (builtin) return { variant: 'success', label: strings.settings.badgeIncluded };
  if (configured) return { variant: 'success', label: strings.settings.connected };
  return { variant: 'neutral', label: strings.settings.notConnected };
}

function ServiceBlock({
  icon: Icon,
  title,
  hint,
  status,
  children,
}: {
  icon: LucideIcon;
  title: string;
  hint: string;
  status: ServiceStatus;
  children?: ReactNode | undefined;
}): React.JSX.Element {
  return (
    <div className="py-5">
      <div className="flex min-w-0 items-start gap-3">
        <Icon size={16} aria-hidden="true" className="mt-1 shrink-0 text-faint" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <p className="body-strong text-text">{title}</p>
            <Badge variant={status.variant} className="shrink-0">
              {status.label}
            </Badge>
          </div>
          <p className="mt-1 max-w-reading text-caption leading-5 text-muted">{hint}</p>
        </div>
      </div>
      {children ? <div className="mt-4 sm:ps-7">{children}</div> : null}
    </div>
  );
}

export function ServicesSection(): React.JSX.Element {
  const platform = usePlatform();
  const status = useSecretStatus();
  const { settings } = useSettings();

  const jellyfinConnected = status.status.jellyfin && Boolean(settings.jellyfin.baseUrl);

  return (
    <SettingsSection
      id="services"
      title={strings.settings.nav.services}
      description={strings.settings.sectionDescriptions.services}
    >
      <SettingsGroup title={strings.settings.groups.catalog}>
        <ServiceBlock
          icon={Database}
          title={strings.settings.tmdbKey}
          hint={strings.settings.tmdbKeyHint}
          status={serviceStatus(status.status.tmdb, status.status.tmdbBuiltin)}
        >
          <ServiceKeyField
            label={strings.settings.tmdbKey}
            saveLabel={strings.settings.saveTmdbKey}
            configured={status.status.tmdb && !status.status.tmdbBuiltin}
            builtin={status.status.tmdbBuiltin}
            onSave={(value) => status.set('TmdbApiKey', value)}
            onRemove={() => status.remove('TmdbApiKey')}
          />
        </ServiceBlock>

        <ServiceBlock
          icon={Star}
          title={strings.settings.imdbRatings}
          hint={strings.settings.imdbRatingsHint}
          status={{
            variant: status.status.imdb ? 'success' : 'neutral',
            label: status.status.imdb
              ? strings.settings.imdbConfigured
              : strings.settings.badgeCharts,
          }}
        >
          {!status.status.imdb ? (
            <SettingsNote>{strings.settings.imdbSetupHint}</SettingsNote>
          ) : null}
        </ServiceBlock>
      </SettingsGroup>

      {platform.subtitles ? (
        <SettingsGroup title={strings.settings.groups.subtitleServices}>
          <ServiceBlock
            icon={Captions}
            title={strings.settings.openSubtitlesKey}
            hint={strings.settings.openSubtitlesKeyHint}
            status={serviceStatus(status.status.openSubtitles, status.status.openSubtitlesBuiltin)}
          >
            <ServiceKeyField
              label={strings.settings.openSubtitlesKey}
              saveLabel={strings.settings.saveOpenSubtitlesKey}
              configured={status.status.openSubtitles && !status.status.openSubtitlesBuiltin}
              builtin={status.status.openSubtitlesBuiltin}
              onSave={(value) => status.set('OpenSubtitlesApiKey', value)}
              onRemove={() => status.remove('OpenSubtitlesApiKey')}
              validate={async (value) => value.trim().length > 0}
              showTest={false}
            />
            {status.status.openSubtitles ? (
              <div className="mt-4 border-t border-border pt-4">
                <p className="body-strong text-text">{strings.settings.openSubtitlesAccount}</p>
                <p className="mt-1 max-w-reading text-caption leading-5 text-muted">
                  {strings.settings.openSubtitlesAccountHint}
                </p>
                <div className="mt-3">
                  <OpenSubtitlesAccountField
                    configured={status.status.openSubtitlesAccount}
                    onChange={status.refresh}
                  />
                </div>
              </div>
            ) : null}
          </ServiceBlock>

          <ServiceBlock
            icon={FileText}
            title={strings.settings.wyzieKey}
            hint={strings.settings.wyzieKeyHint}
            status={serviceStatus(status.status.wyzie, status.status.wyzieBuiltin)}
          >
            <ServiceKeyField
              label={strings.settings.wyzieKey}
              saveLabel={strings.settings.saveWyzieKey}
              configured={status.status.wyzie && !status.status.wyzieBuiltin}
              builtin={status.status.wyzieBuiltin}
              onSave={(value) => status.set('WyzieApiKey', value)}
              onRemove={() => status.remove('WyzieApiKey')}
              validate={(value) =>
                platform.subtitles?.validateWyzieKey(value) ?? Promise.resolve(false)
              }
            />
          </ServiceBlock>
        </SettingsGroup>
      ) : null}

      <SettingsGroup title={strings.settings.groups.library}>
        <ServiceBlock
          icon={Server}
          title={strings.jellyfin.title}
          hint={strings.jellyfin.hint}
          status={{
            variant: jellyfinConnected ? 'success' : 'neutral',
            label: jellyfinConnected ? strings.settings.connected : strings.settings.notConnected,
          }}
        >
          <JellyfinForm compact />
        </ServiceBlock>
      </SettingsGroup>

      <SettingsNote icon={<ShieldCheck size={16} aria-hidden="true" />}>
        {strings.settings.keySecurityNote}
      </SettingsNote>
    </SettingsSection>
  );
}
