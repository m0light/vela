import { ArrowUpRight, Check, Eye, EyeOff } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { BrandSymbol, BrandWordmark } from '@/components/layout/brand-logo';
import { Button, Dialog, Input, toastError, toastSuccess } from '@/components/ui';
import { checkTmdbKey } from '@/lib/api/tmdb/client';
import { setActiveLanguage } from '@/lib/i18n';
import { usePlatform } from '@/lib/platform/provider';
import { APP_LANGUAGES, detectLocale, LANGUAGES } from '@/lib/settings/schema';
import { useSettings } from '@/lib/settings/use-settings';
import { useSecretStatus } from '@/lib/settings/use-secret-status';
import { strings } from '@/lib/strings';

const TMDB_KEY_URL = 'https://www.themoviedb.org/settings/api';
const TOTAL_STEPS = 2;

function Step({
  number,
  title,
  optional,
  children,
}: {
  number: number;
  title: string;
  optional?: boolean;
  children: ReactNode;
}): React.JSX.Element {
  return (
    <section className="border-t border-border pt-5">
      <div className="mb-4 flex items-center gap-3">
        <span className="text-caption font-semibold tabular-nums text-faint">{number}</span>
        <h2 className="text-body-strong font-semibold text-text">{title}</h2>
        {optional ? (
          <span className="ms-auto text-caption text-faint">{strings.onboarding.optional}</span>
        ) : null}
      </div>
      {children}
    </section>
  );
}

function SelectField({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: readonly (readonly [string, string])[];
  onChange: (value: string) => void;
}): React.JSX.Element {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-small text-muted">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-control-md rounded-none border-0 border-b border-border bg-transparent px-0 text-small focus-visible:border-text focus-visible:ring-0"
      >
        {options.map(([code, name]) => (
          <option key={code} value={code}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}

export function OnboardingScreen(): React.JSX.Element {
  const navigate = useNavigate();
  const platform = usePlatform();
  const { settings, update, updateAsync, isLoading } = useSettings();
  const secrets = useSecretStatus();
  const initial = detectLocale();

  useEffect(() => {
    if (!isLoading && settings.onboardingComplete) navigate('/', { replace: true });
  }, [isLoading, settings.onboardingComplete, navigate]);

  useEffect(() => {
    document.title = `${strings.onboarding.title} · ${strings.app.name}`;
  }, [settings.appLanguage]);

  const [language, setLanguage] = useState(settings.language || initial.language);
  const appLanguage = settings.appLanguage;
  const [key, setKey] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [skipConfirm, setSkipConfirm] = useState(false);

  const checkKey = async (): Promise<boolean> => {
    const result = await checkTmdbKey(key);
    if (result === 'ok') {
      setError(null);
      return true;
    }
    setError(
      result === 'network' ? strings.onboarding.networkError : strings.onboarding.invalidKey,
    );
    return false;
  };

  const testKey = async (): Promise<void> => {
    setBusy(true);
    try {
      if (await checkKey()) toastSuccess(strings.onboarding.keyValid);
    } finally {
      setBusy(false);
    }
  };

  async function finish(saveKey: boolean): Promise<void> {
    setError(null);
    setBusy(true);
    try {
      if (saveKey && key.trim()) {
        if (!(await checkKey())) return;
        try {
          await secrets.set('TmdbApiKey', key.trim());
        } catch {
          setError(strings.onboarding.keychainError);
          return;
        }
      }
      await updateAsync({
        country: initial.country,
        language,
        appLanguage,
        onboardingComplete: true,
      });
      navigate(settings.startPage || '/', { replace: true });
    } catch {
      setError(strings.onboarding.saveError);
      toastError(strings.onboarding.saveError);
    } finally {
      setBusy(false);
    }
  }

  const requestSkip = (): void => {
    if (key.trim()) setSkipConfirm(true);
    else void finish(false);
  };

  const step = secrets.status.tmdbBuiltin || secrets.status.tmdb || key.trim().length > 0 ? 2 : 1;

  const keyGuide = (
    <p className="mb-3 mt-3 text-small leading-5 text-muted">
      {strings.onboarding.getKeyGuide}{' '}
      <button
        type="button"
        onClick={() => void platform.openExternal(TMDB_KEY_URL)}
        className="inline-flex items-center gap-1 font-medium text-[var(--accent)] hover:underline"
      >
        {strings.onboarding.getKeyLink} <ArrowUpRight size={13} aria-hidden="true" />
      </button>
    </p>
  );

  return (
    <main className="relative flex min-h-dvh justify-center bg-bg px-page py-10 sm:py-16">
      <div className="relative w-full max-w-onboarding">
        <header className="mb-10">
          <span dir="ltr" className="inline-flex items-center text-text">
            <BrandSymbol className="size-[26px]" />
            <BrandWordmark className="h-[22px] w-auto" />
          </span>
          <h1 className="mt-7 text-page-title font-semibold text-text">
            {strings.onboarding.title}
          </h1>
          <p className="mt-3 max-w-reading text-body text-muted">{strings.onboarding.intro}</p>
          <div aria-hidden="true" className="mt-6 flex max-w-[220px] gap-1">
            {Array.from({ length: TOTAL_STEPS }, (_, index) => index + 1).map((value) => (
              <span
                key={value}
                className={`h-1 flex-1 rounded-full ${value <= step ? 'bg-text' : 'bg-border'}`}
              />
            ))}
          </div>
          <p className="sr-only">
            {strings.onboarding.stepProgress} {step} {strings.onboarding.of} {TOTAL_STEPS}
          </p>
        </header>

        <div className="space-y-8">
          <Step number={1} title={strings.onboarding.regionStep}>
            <div className="grid gap-3 sm:grid-cols-2">
              <SelectField
                label={strings.settings.appLanguage}
                value={appLanguage}
                options={APP_LANGUAGES}
                onChange={(value) => {
                  const next = value as typeof appLanguage;
                  // Activate before React re-renders this top-level route.
                  setActiveLanguage(next);
                  update({ appLanguage: next });
                }}
              />
              <SelectField
                label={strings.settings.language}
                value={language}
                options={LANGUAGES}
                onChange={(value) => setLanguage(value as typeof language)}
              />
            </div>
          </Step>

          <Step
            number={2}
            title={strings.onboarding.keyStep}
            optional={!secrets.status.tmdbBuiltin}
          >
            {secrets.isLoading ? (
              <p role="status" className="text-small text-muted">
                {strings.states.loading}
              </p>
            ) : secrets.status.tmdbBuiltin ? (
              <>
                <p role="status" className="flex items-center gap-2 text-small text-success">
                  <Check size={15} aria-hidden="true" /> {strings.onboarding.keyIncluded}
                </p>
                {keyGuide}
              </>
            ) : (
              <>
                {keyGuide}
                <label className="flex flex-col gap-1.5">
                  <span className="text-small text-muted">{strings.settings.tmdbKey}</span>
                  <div className="relative">
                    <Input
                      type={showKey ? 'text' : 'password'}
                      autoComplete="off"
                      value={key}
                      onChange={(event) => {
                        setKey(event.target.value);
                        setError(null);
                      }}
                      placeholder={strings.onboarding.keyPlaceholder}
                      aria-invalid={error !== null}
                      aria-describedby={error ? 'onboarding-key-error' : undefined}
                    />
                    <button
                      type="button"
                      aria-label={showKey ? strings.onboarding.hideKey : strings.onboarding.showKey}
                      onClick={() => setShowKey((value) => !value)}
                      className="absolute end-2 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded text-[var(--text-muted)] hover:text-[var(--text)]"
                    >
                      {showKey ? (
                        <EyeOff size={16} aria-hidden="true" />
                      ) : (
                        <Eye size={16} aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </label>
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={busy}
                    disabled={key.trim().length === 0}
                    onClick={() => void testKey()}
                  >
                    {strings.onboarding.testKey}
                  </Button>
                </div>
                {error ? (
                  <p id="onboarding-key-error" role="alert" className="mt-2 text-small text-danger">
                    {error}
                  </p>
                ) : null}
              </>
            )}
          </Step>
        </div>

        <div className="mt-10 flex gap-3">
          <Button className="flex-1" disabled={busy} onClick={() => void finish(true)}>
            {strings.actions.continue}
          </Button>
          <Button variant="secondary" disabled={busy} onClick={requestSkip}>
            {strings.actions.skip}
          </Button>
        </div>

        <p className="mt-8 border-t border-border pt-5 text-caption leading-5 text-faint">
          {strings.onboarding.footer}
        </p>
      </div>

      <Dialog
        open={skipConfirm}
        onOpenChange={setSkipConfirm}
        title={strings.onboarding.skipConfirmTitle}
        description={strings.onboarding.skipConfirmBody}
      >
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setSkipConfirm(false)}>
            {strings.actions.cancel}
          </Button>
          <Button
            onClick={() => {
              setSkipConfirm(false);
              void finish(false);
            }}
          >
            {strings.onboarding.skipAnyway}
          </Button>
        </div>
      </Dialog>
    </main>
  );
}
