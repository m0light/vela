import { Check, Server } from 'lucide-react';
import { useState } from 'react';
import {
  Badge,
  Button,
  Dialog,
  Field,
  Input,
  Switch,
  toastError,
  toastSuccess,
} from '@/components/ui';
import { useSettings } from '@/lib/settings/use-settings';
import { useSecretStatus } from '@/lib/settings/use-secret-status';
import { strings } from '@/lib/strings';
import { isSafeServerUrl } from '@/lib/utils/url';

interface JellyfinInfo {
  ServerName?: string;
  Id?: string;
}

function normalizeBaseUrl(value: string): string | null {
  const trimmed = value.trim().replace(/\/+$/, '');
  if (!isSafeServerUrl(trimmed)) return null;
  return trimmed;
}

type Pending = 'test' | 'connect' | null;

/** Inline Jellyfin connection form shared by onboarding and Settings. */
export function JellyfinForm({ compact = false }: { compact?: boolean }): React.JSX.Element {
  const { settings, updateAsync } = useSettings();
  const secrets = useSecretStatus();
  const [baseUrl, setBaseUrl] = useState(settings.jellyfin.baseUrl ?? '');
  const [token, setToken] = useState('');
  const [pending, setPending] = useState<Pending>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const connected = secrets.status.jellyfin && Boolean(settings.jellyfin.baseUrl);
  const busy = pending !== null;

  const testConnection = async (): Promise<{
    name: string | null;
    userId: string | null;
  } | null> => {
    const normalized = normalizeBaseUrl(baseUrl);
    if (!normalized) {
      setError(strings.jellyfin.invalidUrl);
      return null;
    }
    if (!token.trim()) {
      setError(strings.jellyfin.required);
      return null;
    }

    try {
      const infoResponse = await fetch(`${normalized}/System/Info/Public`, {
        headers: { Accept: 'application/json' },
      });
      if (!infoResponse.ok) {
        setError(strings.jellyfin.connectionFailed);
        return null;
      }
      const info = (await infoResponse.json()) as JellyfinInfo;

      const userResponse = await fetch(`${normalized}/Users/Me`, {
        headers: { Accept: 'application/json', 'X-Emby-Token': token.trim() },
      });
      if (!userResponse.ok) {
        setError(strings.jellyfin.connectionFailed);
        return null;
      }
      const user = (await userResponse.json()) as { Id?: string };

      return { name: info.ServerName ?? null, userId: user.Id ?? null };
    } catch {
      setError(strings.jellyfin.connectionFailed);
      return null;
    }
  };

  const connect = async (): Promise<void> => {
    setPending('connect');
    setError(null);
    try {
      const result = await testConnection();
      if (!result) return;
      await secrets.set('JellyfinToken', token.trim());
      await updateAsync({
        jellyfin: {
          baseUrl: normalizeBaseUrl(baseUrl),
          serverName: result.name,
          userId: result.userId,
        },
      });
      setToken('');
      toastSuccess(strings.jellyfin.connected);
    } catch {
      setError(strings.jellyfin.connectionFailed);
    } finally {
      setPending(null);
    }
  };

  const testOnly = async (): Promise<void> => {
    setPending('test');
    setError(null);
    try {
      const result = await testConnection();
      if (result) toastSuccess(strings.settings.connected);
    } finally {
      setPending(null);
    }
  };

  const disconnect = async (): Promise<void> => {
    setPending('connect');
    try {
      await secrets.remove('JellyfinToken');
      await updateAsync({
        jellyfin: { baseUrl: null, serverName: null, userId: null },
      });
      setConfirmOpen(false);
      toastSuccess(strings.jellyfin.disconnected);
    } catch {
      toastError(strings.states.errorBody);
    } finally {
      setPending(null);
    }
  };

  if (connected) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Server size={16} aria-hidden="true" className="text-muted" />
          <span className="min-w-0 text-small text-text">
            {strings.jellyfin.connectedAs}{' '}
            <span className="font-strong">
              {settings.jellyfin.serverName ?? settings.jellyfin.baseUrl}
            </span>
          </span>
          <Badge variant="success">
            <Check size={13} aria-hidden="true" /> {strings.settings.connected}
          </Badge>
        </div>
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-small text-text">{strings.jellyfin.syncProgress}</p>
            <p className="mt-1 text-caption leading-5 text-muted">
              {strings.settings.notSupportedHint}
            </p>
          </div>
          <Switch
            checked={settings.jellyfin.syncProgress}
            onCheckedChange={(value) => void updateAsync({ jellyfin: { syncProgress: value } })}
            aria-label={strings.jellyfin.syncProgress}
            disabled
            className="shrink-0"
          />
        </div>
        <div className="flex justify-end">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setConfirmOpen(true)}
            disabled={busy}
          >
            {strings.settings.disconnect}
          </Button>
        </div>
        <Dialog
          open={confirmOpen}
          onOpenChange={setConfirmOpen}
          title={strings.settings.disconnect}
          description={strings.jellyfin.disconnectConfirm}
        >
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setConfirmOpen(false)}>
              {strings.actions.cancel}
            </Button>
            <Button variant="danger" loading={busy} onClick={() => void disconnect()}>
              {strings.settings.disconnect}
            </Button>
          </div>
        </Dialog>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {!compact ? <p className="text-small text-muted">{strings.jellyfin.hint}</p> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={strings.jellyfin.serverUrl}>
          <Input
            value={baseUrl}
            onChange={(event) => {
              setBaseUrl(event.target.value);
              setError(null);
            }}
            placeholder={strings.jellyfin.serverUrlPlaceholder}
            autoComplete="url"
          />
        </Field>
        <Field label={strings.jellyfin.token}>
          <Input
            type="password"
            value={token}
            onChange={(event) => {
              setToken(event.target.value);
              setError(null);
            }}
            placeholder={strings.jellyfin.tokenPlaceholder}
            autoComplete="off"
          />
        </Field>
      </div>
      {error ? (
        <p role="alert" className="text-caption text-danger">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          size="sm"
          variant="secondary"
          disabled={busy}
          loading={pending === 'test'}
          onClick={() => void testOnly()}
        >
          {pending === 'test' ? strings.jellyfin.testing : strings.jellyfin.testConnection}
        </Button>
        <Button
          size="sm"
          disabled={busy}
          loading={pending === 'connect'}
          onClick={() => void connect()}
        >
          {strings.jellyfin.connect}
        </Button>
      </div>
    </div>
  );
}
