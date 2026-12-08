import { Search, Settings } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { IconButton } from '@/components/ui/icon-button';
import { useScrolled } from '@/lib/hooks/use-scrolled';
import { getAppLanguage } from '@/lib/i18n';
import { strings } from '@/lib/strings';
import { useUiStore } from '@/lib/stores/ui';
import { cn } from '@/lib/utils/cn';
import { paletteShortcutLabel } from '@/lib/utils/platform';
import { NavMenu } from './nav-menu';
import { BrandSymbol } from './brand-logo';
import { primaryNav } from './navigation';

/**
 * The Dock: a floating glass capsule anchored to the bottom edge. It carries
 * identity, destinations, search and settings, so the page keeps its full
 * height and the top of every page belongs to the content.
 */
export function AppDock(): React.JSX.Element {
  const setPaletteOpen = useUiStore((state) => state.setPaletteOpen);
  const location = useLocation();
  const scrolled = useScrolled({ resetKey: location.key });
  const language = getAppLanguage();
  const items = primaryNav();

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

  const settingsActive = location.pathname === '/settings';

  return (
    <div
      data-dock=""
      data-scrolled={scrolled ? 'true' : 'false'}
      className="pointer-events-none absolute inset-x-0 bottom-0 z-header flex justify-center px-page pb-3 sm:pb-4"
    >
      <div
        className={cn(
          'dock-enter pointer-events-auto flex h-14 items-center gap-1 rounded-full border border-border p-1.5 backdrop-blur-xl',
          'transition-[background-color,box-shadow] duration-[var(--dur-base)] ease-[var(--ease-out)]',
          scrolled ? 'bg-surface/90 shadow-pop' : 'bg-surface/70 shadow-card',
        )}
      >
        <Link
          to="/"
          dir="ltr"
          aria-label={strings.app.name}
          className="group grid size-11 shrink-0 place-items-center rounded-full text-text transition-colors duration-[var(--dur-fast)] hover:bg-bg-hover focus-visible:outline-offset-4"
        >
          <BrandSymbol className="size-[26px] shrink-0" />
        </Link>

        <nav aria-label={strings.nav.primary} className="hidden md:block">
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
            {items.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  cn(
                    'relative flex h-9 items-center rounded-full px-3 text-small font-medium transition-colors duration-[var(--dur-fast)]',
                    isActive ? 'text-text' : 'text-muted hover:text-text',
                  )
                }
              >
                {item.label}
              </NavLink>
            ))}
          </div>
        </nav>

        <span aria-hidden="true" className="mx-1 hidden h-5 w-px bg-border md:block" />

        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          aria-label={strings.nav.search}
          aria-keyshortcuts="Control+K Meta+K"
          className="hidden h-9 items-center gap-2 rounded-full bg-bg-raised/70 px-3 text-small text-muted transition-colors duration-[var(--dur-fast)] hover:bg-bg-hover hover:text-text lg:flex"
        >
          <Search size={15} aria-hidden="true" />
          <span>{strings.nav.search}</span>
          <kbd className="font-sans text-micro font-medium text-faint">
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
          to="/settings"
          aria-label={strings.nav.settings}
          aria-current={settingsActive ? 'page' : undefined}
          className={cn(
            'grid size-11 place-items-center rounded-full transition-colors duration-[var(--dur-fast)]',
            settingsActive
              ? 'bg-accent-soft text-text'
              : 'text-muted hover:bg-bg-hover hover:text-text',
          )}
        >
          <Settings size={17} aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}
