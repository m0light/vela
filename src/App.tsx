import { lazy, Suspense, useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { createHashRouter, RouterProvider } from 'react-router-dom';
import { Toaster } from '@/components/ui/toast';
import { AppShell } from '@/components/layout/app-shell';
import { RouteErrorPage } from '@/components/layout/route-error-page';
import { TitleRouteFallback } from '@/features/title/title-skeleton';
import { ProfileProvider } from '@/lib/profile/provider';
import { createQueryClient } from '@/lib/query/client';
import { PlatformProvider, usePlatformState } from '@/lib/platform/provider';
import { appLanguageDirection, setActiveLanguage } from '@/lib/i18n';
import { useSettings } from '@/lib/settings/use-settings';
import { SETTINGS_QUERY_KEY } from '@/lib/settings/storage';
import { strings } from '@/lib/strings';
import type { Platform } from '@/lib/platform/types';
import { MotionPreference, ThemeProvider } from '@/lib/theme/ThemeProvider';

const HomePage = lazy(() => import('@/routes/home'));
const MoviesPage = lazy(() => import('@/routes/movies'));
const TvPage = lazy(() => import('@/routes/tv'));
const AnimePage = lazy(() => import('@/routes/anime'));
const FreePage = lazy(() => import('@/routes/free'));
const SearchPage = lazy(() => import('@/routes/search'));
const TitlePage = lazy(() => import('@/routes/title'));
const PersonPage = lazy(() => import('@/routes/person'));
const GenrePage = lazy(() => import('@/routes/genre'));
const CollectionPage = lazy(() => import('@/routes/collection'));
const LibraryPage = lazy(() => import('@/routes/library'));
const WatchPage = lazy(() => import('@/routes/watch'));
const SettingsPage = lazy(() => import('@/routes/settings'));
const OnboardingPage = lazy(() => import('@/routes/onboarding'));
const NotFoundPage = lazy(() => import('@/routes/not-found'));
const DevUiPage = lazy(() => import('@/routes/dev-ui'));
const DevProvidersPage = lazy(() => import('@/routes/dev-providers'));
const DevNativeSurfacePage = lazy(() => import('@/routes/dev-native-surface'));

function RouteFallback(): React.JSX.Element {
  return (
    <div className="mx-auto w-full max-w-content animate-pulse space-y-8 p-2" aria-busy="true">
      <div className="h-[clamp(340px,44vw,500px)] rounded-2xl bg-bg-raised" />
      <div className="flex gap-4">
        {Array.from({ length: 6 }, (_, index) => (
          <div
            key={index}
            className="aspect-[2/3] w-[var(--layout-poster-sm)] shrink-0 rounded-md bg-bg-raised sm:w-[var(--layout-poster-md)]"
          />
        ))}
      </div>
    </div>
  );
}

function route(node: ReactNode): React.JSX.Element {
  return <Suspense fallback={<RouteFallback />}>{node}</Suspense>;
}

export const router = createHashRouter([
  ...(import.meta.env.DEV || import.meta.env.VITE_DEV_ROUTES === '1'
    ? [
        {
          path: '/dev/native-surface',
          element: route(<DevNativeSurfacePage />),
          errorElement: <RouteErrorPage />,
        },
      ]
    : []),
  {
    path: '/onboarding',
    element: route(<OnboardingPage />),
    errorElement: <RouteErrorPage />,
  },
  {
    path: '/watch/:sourceId',
    element: route(<WatchPage />),
    errorElement: <RouteErrorPage />,
  },
  {
    path: '/',
    element: <AppShell />,
    errorElement: <RouteErrorPage />,
    children: [
      ...(import.meta.env.DEV || import.meta.env.VITE_DEV_ROUTES === '1'
        ? [
            {
              path: 'dev/ui',
              element: route(<DevUiPage />),
            },
            {
              path: 'dev/providers',
              element: route(<DevProvidersPage />),
            },
          ]
        : []),
      { index: true, element: route(<HomePage />) },
      { path: 'movies', element: route(<MoviesPage />) },
      { path: 'tv', element: route(<TvPage />) },
      { path: 'anime', element: route(<AnimePage />) },
      { path: 'free', element: route(<FreePage />) },
      { path: 'search', element: route(<SearchPage />) },
      {
        path: 'title/:type/:id',
        element: (
          <Suspense fallback={<TitleRouteFallback />}>
            <TitlePage />
          </Suspense>
        ),
        errorElement: <RouteErrorPage />,
      },
      { path: 'person/:id', element: route(<PersonPage />) },
      { path: 'genre/:type/:id', element: route(<GenrePage />) },
      { path: 'collection/:id', element: route(<CollectionPage />) },
      { path: 'library', element: route(<LibraryPage />) },
      { path: 'settings', element: route(<SettingsPage />) },
      { path: '*', element: route(<NotFoundPage />) },
    ],
  },
]);

export interface AppProvidersProps {
  children: ReactNode;
  /** Test seam: inject a memory platform to avoid the Electron bridge entirely. */
  platform?: Platform | undefined;
}

/** Toasts follow the app theme rather than the OS theme. */
function AppToaster(): React.JSX.Element {
  const { settings } = useSettings();
  return (
    <Toaster
      theme={settings.theme}
      position={settings.appLanguage === 'ar' ? 'bottom-left' : 'bottom-right'}
      offset={24}
      containerAriaLabel={strings.common.notifications}
    />
  );
}

/**
 * Activates the interface dictionary before descendants render and sets the
 * document language/direction. The shell and page already subscribe to the
 * settings query, so the language change re-renders them in the new copy
 * without remounting the router (which would lose the current route).
 */
function Localization({ children }: { children: ReactNode }): React.JSX.Element {
  const { settings } = useSettings();
  const queryClient = useQueryClient();
  const language = settings.appLanguage;
  setActiveLanguage(language);

  // Query updates can render a leaf (for example the top-level onboarding
  // route) before this component. Mirror cache writes synchronously so the
  // dictionary is already active when that leaf renders.
  useEffect(
    () =>
      queryClient.getQueryCache().subscribe((event) => {
        if (event.type !== 'updated' || event.query.queryKey[0] !== SETTINGS_QUERY_KEY[0]) {
          return;
        }
        const data = event.query.state.data as { appLanguage?: unknown } | undefined;
        if (data?.appLanguage === 'en' || data?.appLanguage === 'ar') {
          setActiveLanguage(data.appLanguage);
        }
      }),
    [queryClient],
  );

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.lang = language;
    root.dir = appLanguageDirection(language);
  }, [language]);

  return (
    <>
      <BrowserPreviewBadge />
      {children}
    </>
  );
}

/** Browser previews keep data in localStorage; the desktop shell hides this. */
function BrowserPreviewBadge(): React.JSX.Element | null {
  const { platform } = usePlatformState();
  if (platform?.kind !== 'web') return null;
  return (
    <div
      role="status"
      className="pointer-events-none fixed top-[calc(var(--layout-topbar)+var(--space-3))] start-4 z-toast flex items-center gap-2 rounded-full bg-bg-raised/90 px-3 py-1.5 text-caption text-muted backdrop-blur"
    >
      <span aria-hidden="true" className="size-1.5 rounded-full bg-warning" />
      {strings.states.browserBanner}
    </div>
  );
}

export function AppProviders({ children, platform }: AppProvidersProps): React.JSX.Element {
  const [queryClient] = useState(createQueryClient);
  return (
    <QueryClientProvider client={queryClient}>
      <PlatformProvider platform={platform}>
        <Localization>
          <ThemeProvider>
            <MotionPreference />
            <ProfileProvider>
              <AppToaster />
              {children}
            </ProfileProvider>
          </ThemeProvider>
        </Localization>
      </PlatformProvider>
    </QueryClientProvider>
  );
}

export default function App(): React.JSX.Element {
  return (
    <AppProviders>
      <RouterProvider router={router} />
    </AppProviders>
  );
}
