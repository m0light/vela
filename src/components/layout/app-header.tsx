import { Search, User } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { IconButton } from '@/components/ui/icon-button';
import { useScrolled } from '@/lib/hooks/use-scrolled';
import { getAppLanguage } from '@/lib/i18n';
import { useProfile } from '@/lib/profile/provider';
import { strings } from '@/lib/strings';
import { useUiStore } from '@/lib/stores/ui';
import { cn } from '@/lib/utils/cn';
import { paletteShortcutLabel } from '@/lib/utils/platform';
import { NavMenu } from './nav-menu';
import { BrandSymbol, BrandWordmark } from './brand-logo';
import { primaryNav } from './navigation';

/**
 * The app header: a transparent bar pinned to the top edge, over the scroll
 * region. It carries identity, destinations, search and the active profile;
 * once content scrolls underneath it turns into a glass surface so labels stay
 * readable. The bar shares the page gutter with the content below it.
 */
export function AppHeader(): React.JSX.Element {
  const setPaletteOpen = useUiStore((state) => state.setPaletteOpen);
  const location = useLocation();
  const scrolled = useScrolled({ resetKey: location.key });
  const language = getAppLanguage();
  const items = primaryNav();
  const { activeProfile } = useProfile();

  const navRef = useRef<HTMLDivElement>(null);
  const [indicator, setIndicator] = useState({ x: 0, width: 0 });
  const [ready, setReady] = useState(false);

  const measure = useCallback(() => {
    const nav = navRef.current;
    if (!nav) return;
    const active = nav.querySelector<HTMLElement>('a[aria-current="page"]');
    const x = active?.offsetLeft ?? 0;
    const width = active?.offsetWidth ?? 0;
    setIndicator((current) =>
      current.x === x && current.width === width ? current : { x, width },
    );
  }, []);

  useLayoutEffect(() => {
    measure();
  }, [measure, location.pathname, language]);

  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;

    const observer = new ResizeObserver(measure);
    observer.observe(nav);
    for (const link of Array.from(nav.querySelectorAll('a'))) observer.observe(link);

    const onResize = (): void => measure();
    window.addEventListener('resize', onResize);

    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => setReady(true));
    });

    return () => {
      observer.disconnect();
      window.removeEventListener('resize', onResize);
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [measure]);

  const settingsActive = location.pathname.startsWith('/settings');
  const profileInitial = activeProfile?.name.trim().slice(0, 1).toUpperCase();

  return (
    <div
      data-header=""
      data-scrolled={scrolled ? 'true' : 'false'}
      className={cn(
        'pointer-events-none absolute inset-x-0 top-0 z-header border-b',
        'transition-[background-color,border-color,box-shadow] duration-[var(--dur-base)] ease-[var(--ease-out)]',
        scrolled
          ? 'border-border bg-surface/90 shadow-card backdrop-blur-xl'
          : 'border-transparent bg-transparent',
      )}
    >
      <div className="header-enter pointer-events-auto mx-auto h-topbar w-full max-w-content px-page">
        <div className="grid h-full grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3">
          <Link
            to="/"
            dir="ltr"
            aria-label={strings.app.name}
            className="col-start-1 flex shrink-0 items-center gap-2.5 justify-self-start rounded-full text-text focus-visible:outline-offset-4"
          >
            <BrandSymbol className="size-[26px] shrink-0" />
            <BrandWordmark className="hidden h-[22px] w-auto sm:block md:hidden lg:block" />
          </Link>

          <nav
            aria-label={strings.nav.primary}
            className="col-start-2 hidden min-w-0 justify-self-center md:block"
          >
            <div className="rounded-full border border-border bg-bg-raised/45 p-1">
              <div ref={navRef} className="relative flex items-center">
                <span
                  aria-hidden="true"
                  className={cn(
                    'absolute left-0 top-1/2 h-9 rounded-full bg-accent-soft',
                    ready &&
                      'transition-[transform,width] duration-[var(--dur-base)] ease-[var(--ease-out)]',
                  )}
                  style={{ width: indicator.width, transform: `translate(${indicator.x}px, -50%)` }}
                />
                {items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.to === '/'}
                      className={({ isActive }) =>
                        cn(
                          'relative flex h-9 items-center gap-2 rounded-full px-3.5 text-small font-medium transition-colors duration-[var(--dur-fast)]',
                          isActive ? 'text-text' : 'text-muted hover:text-text',
                        )
                      }
                    >
                      <Icon size={16} aria-hidden="true" />
                      {item.label}
                    </NavLink>
                  );
                })}
              </div>
            </div>
          </nav>

          <div className="col-start-3 flex min-w-0 items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label={strings.nav.search}
              aria-keyshortcuts="Control+K Meta+K"
              className="hidden h-9 min-w-0 max-w-[var(--layout-search)] flex-1 items-center gap-2 rounded-full border border-border bg-bg-raised/60 px-3 text-small text-faint transition-colors duration-[var(--dur-fast)] hover:bg-bg-hover hover:text-text lg:flex"
            >
              <Search size={15} aria-hidden="true" />
              <span className="flex-1 truncate text-start">{strings.nav.searchPlaceholder}</span>
              <kbd className="hidden font-sans text-micro font-medium text-faint xl:inline">
                {paletteShortcutLabel()}
              </kbd>
            </button>

            <IconButton
              aria-label={strings.nav.search}
              aria-keyshortcuts="Control+K Meta+K"
              icon={<Search aria-hidden="true" size={17} />}
              onClick={() => setPaletteOpen(true)}
              className="text-muted lg:hidden"
            />

            <NavMenu items={items} />

            <Link
              to="/settings?tab=profiles"
              aria-label={strings.nav.settings}
              aria-current={settingsActive ? 'page' : undefined}
              className={cn(
                'grid size-10 shrink-0 place-items-center rounded-full border border-border bg-[image:var(--avatar-gradient)] text-small font-semibold text-media-ink transition-[filter,border-color] duration-[var(--dur-fast)]',
                'hover:border-border-strong hover:brightness-110 focus-visible:outline-offset-4',
              )}
            >
              {profileInitial ? profileInitial : <User size={16} aria-hidden="true" />}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
