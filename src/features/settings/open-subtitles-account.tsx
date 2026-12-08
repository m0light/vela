import { Check } from 'lucide-react';
import { useState } from 'react';
import { Button, Input, toastError, toastSuccess } from '@/components/ui';
import { usePlatform } from '@/lib/platform/provider';
import { useSecretStatus } from '@/lib/settings/use-secret-status';
import { strings } from '@/lib/strings';

function accountErrorMessage(reason: string): string {
  switch (reason) {
    case 'invalid-key':
      return strings.settings.openSubtitlesKeyInvalid;
    case 'rate-limited':
      return strings.settings.openSubtitlesRateLimited;
    case 'network':
      return strings.settings.openSubtitlesNetwork;
    case 'missing-key':
      return strings.settings.openSubtitlesMissingKey;
    case 'invalid-account':
      return strings.settings.openSubtitlesAccountInvalid;
    default:
      return strings.settings.openSubtitlesUnknownError;
  }
}

/** Sign-in form for the OpenSubtitles download account; credentials never leave the keychain. */
export function OpenSubtitlesAccountField({
  configured,
  onChange,
}: {
  configured: boolean;
  onChange: () => Promise<void>;
}): React.JSX.Element {
  const platform = usePlatform();
  const { set, remove } = useSecretStatus();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [replace, setReplace] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (): Promise<void> => {
    const cleanUsername = username.trim();
    if (!cleanUsername || !password) return;
    setBusy(true);
    setError(null);
    try {
      const result = await platform.subtitles?.validateAccount(cleanUsername, password);
      if (!result?.ok) {
        setError(accountErrorMessage(result?.reason ?? 'unknown'));
        return;
      }
      try {
        await set('OpenSubtitlesUsername', cleanUsername);
        await set('OpenSubtitlesPassword', password);
      } catch {
        toastError(strings.states.errorBody);
        return;
      }
      setUsername('');
      setPassword('');
      setReplace(false);
      toastSuccess(strings.settings.openSubtitlesAccountSaved);
      await onChange();
    } catch {
      setError(strings.settings.openSubtitlesNetwork);
    } finally {
      setBusy(false);
    }
  };

  const signOut = async (): Promise<void> => {
    setBusy(true);
    try {
      await remove('OpenSubtitlesUsername');
      await remove('OpenSubtitlesPassword');
      setReplace(false);
      toastSuccess(strings.settings.signedOut);
      await onChange();
    } catch {
      toastError(strings.states.errorBody);
    } finally {
      setBusy(false);
    }
  };

  if (configured && !replace) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <p className="flex items-center gap-1.5 text-small text-success">
          <Check size={15} aria-hidden="true" /> {strings.settings.openSubtitlesAccountSaved}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => setReplace(true)}>
            {strings.settings.replaceKey}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="text-danger hover:text-danger"
            loading={busy}
            onClick={() => void signOut()}
          >
            {strings.settings.removeOpenSubtitlesAccount}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy) void save();
      }}
    >
      <div className="grid gap-2 sm:grid-cols-2">
        <Input
          type="text"
          aria-label={strings.settings.openSubtitlesUsername}
          placeholder={strings.settings.openSubtitlesUsername}
          value={username}
          autoComplete="username"
          onChange={(event) => {
            setUsername(event.target.value);
            setError(null);
          }}
        />
        <Input
          type="password"
          aria-label={strings.settings.openSubtitlesPassword}
          placeholder={strings.settings.openSubtitlesPassword}
          value={password}
          autoComplete="current-password"
          onChange={(event) => {
            setPassword(event.target.value);
            setError(null);
          }}
        />
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        {replace ? (
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => setReplace(false)}>
            {strings.actions.cancel}
          </Button>
        ) : null}
        <Button
          type="submit"
          size="sm"
          disabled={busy || !username.trim() || !password}
          loading={busy}
        >
          {strings.settings.saveOpenSubtitlesAccount}
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-caption text-danger">
          {error}
        </p>
      ) : null}
    </form>
  );
}
