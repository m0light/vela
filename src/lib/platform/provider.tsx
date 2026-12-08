import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { configureImdbRatings } from '@/lib/api/imdb/ratings';
import { configureMetadataCache } from '@/lib/api/tmdb/cache';
import { BrandSymbol, BrandWordmark } from '@/components/layout/brand-logo';
import { strings } from '@/lib/strings';
import { createPlatform } from './index';
import type { Platform } from './types';

export interface PlatformState {
  platform: Platform | null;
  status: 'loading' | 'ready' | 'error';
  error: Error | null;
}

const PlatformContext = createContext<PlatformState | null>(null);

export interface PlatformProviderProps {
  children: ReactNode;
  /** Injected in tests and Storybook-style previews. */
  platform?: Platform | undefined;
}

export function PlatformProvider({ children, platform }: PlatformProviderProps): React.JSX.Element {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<PlatformState>(() => {
    if (platform) {
      // Injections (tests, previews) are ready before effects run, so wire the
      // module-level adapters during initialization.
      configureMetadataCache(platform.db.metadataCache);
      configureImdbRatings((items) => platform.metadata.imdbRatings(items));
      return { platform, status: 'ready', error: null };
    }
    return { platform: null, status: 'loading', error: null };
  });

  useEffect(() => {
    if (platform) {
      configureMetadataCache(platform.db.metadataCache);
      configureImdbRatings((items) => platform.metadata.imdbRatings(items));
      setState({ platform, status: 'ready', error: null });
      return;
    }
    let active = true;
    setState((current) =>
      current.status === 'error' ? { ...current, status: 'loading', error: null } : current,
    );
    createPlatform()
      .then((created) => {
        if (!active) return;
        configureMetadataCache(created.db.metadataCache);
        configureImdbRatings((items) => created.metadata.imdbRatings(items));
        setState({ platform: created, status: 'ready', error: null });
      })
      .catch((cause: unknown) => {
        if (active) {
          setState({
            platform: null,
            status: 'error',
            error: cause instanceof Error ? cause : new Error(String(cause)),
          });
        }
      });
    return () => {
      active = false;
    };
  }, [platform, attempt]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);

  const value = useMemo(() => state, [state]);

  // Downstream providers and routes all assume a live platform. Gate them
  // instead of letting each hook handle the loading state separately.
  if (state.status !== 'ready' || !state.platform) {
    const diagnostics = [
      `${strings.app.name} ${strings.app.version}`,
      `OS: ${typeof navigator === 'undefined' ? 'unknown' : navigator.userAgent}`,
      `Time: ${new Date().toISOString()}`,
      `Startup error: ${state.error?.message ?? 'none'}`,
      'Logs stay local and are never uploaded.',
    ].join('\n');

    return (
      <PlatformContext.Provider value={value}>
        <div className="grid min-h-dvh place-items-center bg-bg px-6 text-text">
          <div
            className="max-w-md text-center"
            role={state.status === 'error' ? 'alert' : 'status'}
          >
            <span dir="ltr" className="inline-flex items-center justify-center text-text">
              <BrandSymbol className="size-[26px]" />
              <BrandWordmark className="h-[22px] w-auto" />
            </span>
            {state.status === 'error' ? (
              <>
                <h1 className="mt-3 text-h3 font-semibold">{strings.states.startError}</h1>
                <p className="mt-2 text-body text-muted">
                  {state.error?.message ?? strings.states.errorBody}
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={retry}
                    className="h-control-lg rounded-full bg-accent px-5 font-semibold text-inverse"
                  >
                    {strings.actions.retry}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(diagnostics);
                    }}
                    className="h-control-lg rounded-full border border-border-strong bg-surface-soft px-5"
                  >
                    {strings.actions.copyDiagnostics}
                  </button>
                </div>
              </>
            ) : (
              <p className="mt-3 text-body text-muted">{strings.states.starting}</p>
            )}
          </div>
        </div>
      </PlatformContext.Provider>
    );
  }

  return <PlatformContext.Provider value={value}>{children}</PlatformContext.Provider>;
}

export function usePlatformState(): PlatformState {
  const context = useContext(PlatformContext);
  if (!context) throw new Error('usePlatformState must be used inside PlatformProvider');
  return context;
}

/** Components use this instead of importing Electron APIs directly. */
export function usePlatform(): Platform {
  const { platform } = usePlatformState();
  if (!platform) throw new Error('Platform is not ready yet');
  return platform;
}

/**
 * For hooks that also run in isolated tests without a PlatformProvider. Real
 * UI code should prefer `usePlatform`; a null here only means platform-backed
 * features are unavailable, not that the app is broken.
 */
export function useOptionalPlatform(): Platform | null {
  return useContext(PlatformContext)?.platform ?? null;
}
