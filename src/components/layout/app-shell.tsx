import { useEffect, useLayoutEffect, useRef } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useGlobalShortcuts } from '@/lib/hooks/use-global-shortcuts';
import { useSettings } from '@/lib/settings/use-settings';
import { strings } from '@/lib/strings';
import { AppHeader } from './app-header';
import { CommandPalette, ShortcutsDialog } from './command-palette';
import { MobileNav } from './mobile-nav';
import { PosterTransitionLayer } from '@/components/media/poster-transition';

const scrollPositions = new Map<string, number>();

export function AppShell(): React.JSX.Element {
  const location = useLocation();
  const navigate = useNavigate();
  const { settings, isLoading } = useSettings();
  const mainRef = useRef<HTMLElement>(null);
  const initialPath = useRef(location.pathname);
  const redirectChecked = useRef(false);

  useGlobalShortcuts();

  // A fresh launch at "/" opens the chosen start page once. Deep links and
  // back/forward navigation are never overridden.
  useEffect(() => {
    if (redirectChecked.current || isLoading) return;
    redirectChecked.current = true;
    if (!settings.onboardingComplete) return;
    if (initialPath.current !== '/' || location.search !== '') return;
    if (location.pathname !== '/' || settings.startPage === '/') return;
    navigate(settings.startPage, { replace: true });
  }, [
    isLoading,
    settings.onboardingComplete,
    settings.startPage,
    location.pathname,
    location.search,
    navigate,
  ]);

  // Focus and title follow the route so screen readers and the taskbar agree.
  // Lazy routes can mount their h1 after this effect runs, so watch the main
  // region until it appears instead of settling for the app name forever.
  // Only pathname changes refocus: query-only changes (settings sections,
  // filters) keep the same page title and must not move the user's focus.
  useEffect(() => {
    const main = mainRef.current;
    if (!main) return;
    let focusedHeading: HTMLElement | null = null;

    const apply = (): void => {
      const heading = main.querySelector<HTMLElement>('h1');
      if (!heading) return;
      document.title = `${heading.textContent?.trim() ?? strings.app.name} · ${strings.app.name}`;
      if (heading !== focusedHeading) {
        focusedHeading = heading;
        heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
      }
    };

    const frame = requestAnimationFrame(apply);
    const observer = new MutationObserver(apply);
    observer.observe(main, { childList: true, subtree: true });
    const timer = setTimeout(() => {
      if (!main.querySelector('h1')) {
        main.focus({ preventScroll: true });
        document.title = strings.app.name;
      }
    }, 2000);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      clearTimeout(timer);
    };
  }, [location.pathname, settings.appLanguage]);

  const scrollKey = `${location.pathname}${location.search}|${location.key || ''}`;
  const activeScrollKeyRef = useRef(scrollKey);
  activeScrollKeyRef.current = scrollKey;

  useLayoutEffect(() => {
    const main = mainRef.current;
    if (!main) return;
    main.scrollTop = scrollPositions.get(activeScrollKeyRef.current) ?? 0;
  }, [location.key, location.pathname, location.search]);

  // Save while scrolling, not when the next route has already replaced this
  // page: reading `scrollTop` in the effect cleanup runs after the DOM swap,
  // when the browser has already clamped it and the old position is gone.
  useEffect(() => {
    const main = mainRef.current;
    if (!main) return;
    const save = (): void => {
      scrollPositions.set(activeScrollKeyRef.current, main.scrollTop);
    };
    main.addEventListener('scroll', save, { passive: true });
    return () => main.removeEventListener('scroll', save);
  }, []);

  return (
    <div className="app-shell safe-area-top safe-area-bottom flex h-dvh w-full overflow-hidden bg-surface text-text">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:start-4 focus:top-4 focus:z-toast focus:rounded-full focus:bg-accent focus:px-4 focus:py-2 focus:text-inverse"
      >
        {strings.nav.skipToContent}
      </a>
      <div className="relative flex h-full w-full flex-col overflow-hidden bg-surface">
        <AppHeader />
        <main
          ref={mainRef}
          id="main-content"
          tabIndex={-1}
          className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-page pt-topbar pb-20 focus:outline-none"
        >
          <Outlet />
        </main>
        <MobileNav />
      </div>
      <CommandPalette />
      <ShortcutsDialog />
      <PosterTransitionLayer />
    </div>
  );
}
