import { useQuery, useQueryClient } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Dialog, toastError, toastSuccess } from '@/components/ui';
import { LOCALE_SCOPED_QUERY_ROOTS } from '@/lib/api/query-keys';
import { usePlatform } from '@/lib/platform/provider';
import { useSettings } from '@/lib/settings/use-settings';
import { strings } from '@/lib/strings';
import { SettingsRow } from '../settings-controls';
import { SettingsGroup, SettingsSection } from '../settings-layout';

export function DeviceSection(): React.JSX.Element {
  const platform = usePlatform();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { updateAsync } = useSettings();
  const dataDir = useQuery({
    queryKey: ['dataDir'],
    queryFn: () => platform.dataDir(),
    staleTime: Infinity,
  });
  const [clearOpen, setClearOpen] = useState(false);
  const [clearing, setClearing] = useState(false);

  const clearCache = async (): Promise<void> => {
    setClearing(true);
    try {
      await platform.db.metadataCache.clearAll();
      for (const root of LOCALE_SCOPED_QUERY_ROOTS) {
        await queryClient.invalidateQueries({ queryKey: [root] });
      }
      setClearOpen(false);
      toastSuccess(strings.settings.cacheCleared);
    } catch {
      toastError(strings.settings.cacheClearFailed);
    } finally {
      setClearing(false);
    }
  };

  const showWelcome = async (): Promise<void> => {
    try {
      await updateAsync({ onboardingComplete: false });
      navigate('/onboarding');
    } catch {
      toastError(strings.settings.saveFailed);
    }
  };

  const copyPath = async (): Promise<void> => {
    const value = dataDir.data;
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      toastSuccess(strings.actions.pathCopied);
    } catch {
      toastError(strings.actions.pathCopyFailed);
    }
  };

  return (
    <SettingsSection
      id="device"
      title={strings.settings.nav.device}
      description={strings.settings.sectionDescriptions.device}
    >
      <SettingsGroup title={strings.settings.groups.storage}>
        <div className="py-4 sm:py-5">
          <p className="body-strong text-text">{strings.settings.dataFolder}</p>
          <p className="mt-1 max-w-reading text-caption leading-5 text-muted">
            {strings.settings.dataFolderHint}
          </p>
          <div className="mt-3 flex min-w-0 items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-xs bg-bg-raised px-2 py-1.5 font-mono text-caption text-muted">
              {dataDir.data ?? '…'}
            </code>
            <Button
              size="sm"
              variant="secondary"
              className="shrink-0"
              disabled={!dataDir.data}
              onClick={() => void copyPath()}
            >
              {strings.actions.copyPath}
            </Button>
          </div>
        </div>
        <SettingsRow
          title={strings.settings.clearCache}
          hint={strings.settings.clearCacheConfirm}
          control={
            <Button size="sm" variant="secondary" onClick={() => setClearOpen(true)}>
              {strings.settings.clearCache}
            </Button>
          }
        />
      </SettingsGroup>

      <SettingsGroup title={strings.settings.groups.updates}>
        <SettingsRow
          title={strings.settings.showWelcome}
          hint={strings.settings.showWelcomeHint}
          control={
            <Button size="sm" variant="secondary" onClick={() => void showWelcome()}>
              {strings.settings.showWelcome}
            </Button>
          }
        />
        <SettingsRow
          title={strings.settings.checkUpdates}
          hint={strings.settings.updateDesktopOnly}
          control={<CheckUpdateButton />}
        />
      </SettingsGroup>

      <SettingsGroup title={strings.settings.groups.about}>
        <div className="space-y-3 py-5">
          <p className="body-strong text-text">
            {strings.app.name} v{strings.app.version}
          </p>
          <p className="max-w-reading text-small leading-6 text-muted">
            {strings.settings.aboutBody}
          </p>
          <p className="max-w-reading text-caption leading-5 text-muted">
            {strings.settings.attribution}
          </p>
          <p className="max-w-reading text-caption leading-5 text-muted">
            {strings.settings.noTelemetry}
          </p>
          <p className="max-w-reading text-caption leading-5 text-muted">
            {strings.settings.logs}: {strings.settings.logsLocal}
          </p>
          <p className="max-w-reading text-caption leading-5 text-muted">
            {strings.settings.licenses}: {strings.settings.licensesBody}
          </p>
        </div>
      </SettingsGroup>

      <Dialog
        open={clearOpen}
        onOpenChange={setClearOpen}
        title={strings.settings.clearCache}
        description={strings.settings.clearCacheConfirm}
      >
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setClearOpen(false)}>
            {strings.actions.cancel}
          </Button>
          <Button variant="danger" loading={clearing} onClick={() => void clearCache()}>
            {strings.settings.clearCache}
          </Button>
        </div>
      </Dialog>
    </SettingsSection>
  );
}

function CheckUpdateButton(): React.JSX.Element {
  const platform = usePlatform();
  const [busy, setBusy] = useState(false);

  const check = async (): Promise<void> => {
    if (!platform.checkUpdate) {
      toastSuccess(strings.settings.updateDesktopOnly);
      return;
    }
    setBusy(true);
    try {
      const version = await platform.checkUpdate();
      toastSuccess(
        version ? `${strings.settings.updateAvailable} ${version}` : strings.settings.upToDate,
      );
    } catch {
      toastError(strings.settings.updateFailed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button size="sm" variant="secondary" loading={busy} onClick={() => void check()}>
      <RefreshCw size={15} aria-hidden="true" /> {strings.settings.checkUpdates}
    </Button>
  );
}
