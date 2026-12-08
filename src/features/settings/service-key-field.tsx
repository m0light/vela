import { Check, Eye, EyeOff } from 'lucide-react';
import { useState } from 'react';
import { Button, Dialog, IconButton, Input, toastError, toastSuccess } from '@/components/ui';
import { validateTmdbKey } from '@/lib/api/tmdb/client';
import { strings } from '@/lib/strings';

type Pending = 'test' | 'save' | 'remove' | null;

/**
 * One secret in, one success line out. The stored value is never read back;
 * the field only accepts a replacement and the row reports whether the
 * keychain holds a usable credential.
 */
export function ServiceKeyField({
  label,
  saveLabel,
  configured,
  builtin = false,
  onSave,
  onRemove,
  validate = validateTmdbKey,
  placeholder = strings.onboarding.keyPlaceholder,
  showTest = true,
}: {
  label: string;
  saveLabel: string;
  configured: boolean;
  builtin?: boolean;
  onSave: (value: string) => Promise<void>;
  onRemove: () => Promise<void>;
  /** Provider-specific key check; defaults to the TMDB configuration endpoint. */
  validate?: (value: string) => Promise<boolean>;
  placeholder?: string;
  /** OpenSubtitles keys can only be verified together with an account. */
  showTest?: boolean;
}): React.JSX.Element {
  const [value, setValue] = useState('');
  const [pending, setPending] = useState<Pending>(null);
  const [useOwn, setUseOwn] = useState(false);
  const [replace, setReplace] = useState(false);
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);

  const busy = pending !== null;

  const test = async (): Promise<void> => {
    setPending('test');
    setError(null);
    try {
      const valid = await validate(value.trim());
      if (!valid) {
        setError(strings.settings.keyInvalid);
        return;
      }
      toastSuccess(strings.settings.keyWorks);
    } catch {
      setError(strings.settings.keyInvalid);
    } finally {
      setPending(null);
    }
  };

  const save = async (): Promise<void> => {
    setPending('save');
    setError(null);
    let valid = false;
    try {
      valid = await validate(value.trim());
    } catch {
      valid = false;
    }
    if (!valid) {
      setError(strings.settings.keyInvalid);
      setPending(null);
      return;
    }
    try {
      await onSave(value.trim());
      setValue('');
      setReplace(false);
      setUseOwn(false);
      toastSuccess(strings.settings.keychainSaved);
    } catch {
      toastError(strings.states.errorBody);
    } finally {
      setPending(null);
    }
  };

  const remove = async (): Promise<void> => {
    setPending('remove');
    try {
      await onRemove();
      setConfirmRemove(false);
      toastSuccess(strings.settings.keyRemoved);
    } catch {
      toastError(strings.states.errorBody);
    } finally {
      setPending(null);
    }
  };

  const cancel = (): void => {
    setReplace(false);
    setUseOwn(false);
    setValue('');
    setError(null);
  };

  if (configured && !replace) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <p className="flex items-center gap-1.5 text-small text-success">
          <Check size={15} aria-hidden="true" /> {strings.settings.keychainSaved}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => setReplace(true)}>
            {strings.settings.replaceKey}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="text-danger hover:text-danger"
            onClick={() => setConfirmRemove(true)}
          >
            {strings.settings.removeKey}
          </Button>
        </div>
        <Dialog
          open={confirmRemove}
          onOpenChange={setConfirmRemove}
          title={strings.settings.removeKey}
          description={strings.settings.removeKeyConfirm}
        >
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setConfirmRemove(false)}>
              {strings.actions.cancel}
            </Button>
            <Button variant="danger" loading={pending === 'remove'} onClick={() => void remove()}>
              {strings.settings.removeKey}
            </Button>
          </div>
        </Dialog>
      </div>
    );
  }

  if (builtin && !useOwn) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <p className="flex items-center gap-1.5 text-small text-success">
          <Check size={15} aria-hidden="true" /> {strings.settings.builtinKeyHint}
        </p>
        <Button size="sm" variant="secondary" onClick={() => setUseOwn(true)}>
          {strings.settings.useOwnKey}
        </Button>
      </div>
    );
  }

  const canCancel = replace || (builtin && useOwn);

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy && value.trim()) void save();
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 basis-56">
          <Input
            type={show ? 'text' : 'password'}
            aria-label={label}
            placeholder={placeholder}
            value={value}
            autoComplete="off"
            onChange={(event) => {
              setValue(event.target.value);
              setError(null);
            }}
            className="pe-12"
          />
          <IconButton
            type="button"
            size="sm"
            variant="ghost"
            aria-label={show ? strings.settings.hideKey : strings.settings.showKey}
            icon={
              show ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />
            }
            disabled={busy}
            onClick={() => setShow((current) => !current)}
            className="absolute end-1 top-1/2 -translate-y-1/2"
          />
        </div>
        {showTest ? (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={busy || value.trim().length === 0}
            loading={pending === 'test'}
            onClick={() => void test()}
          >
            {strings.settings.testKey}
          </Button>
        ) : null}
        <Button
          type="submit"
          size="sm"
          disabled={busy || value.trim().length === 0}
          loading={pending === 'save'}
        >
          {saveLabel}
        </Button>
        {canCancel ? (
          <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={cancel}>
            {strings.actions.cancel}
          </Button>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="text-caption text-danger">
          {error}
        </p>
      ) : null}
    </form>
  );
}
