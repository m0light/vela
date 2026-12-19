import { NavLink } from 'react-router-dom';
import { strings } from '@/lib/strings';
import { cn } from '@/lib/utils/cn';
import { primaryNav } from './navigation';

/**
 * Small-screen primary navigation: a bottom tab bar that replaces the header
 * pill below `md`. It sits in the shell's flex column below the scroll region,
 * so the safe-area padding on the shell keeps it clear of the home indicator.
 */
export function MobileNav(): React.JSX.Element {
  const items = primaryNav();

  return (
    <div data-mobile-nav="" className="shrink-0 border-t border-border bg-surface md:hidden">
      <nav aria-label={strings.nav.primary} className="px-page">
        <div className="flex items-stretch gap-1 py-1">
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  cn(
                    'group flex h-14 min-w-0 flex-1 basis-0 flex-col items-center justify-center gap-1 rounded-lg text-caption transition-colors duration-[var(--dur-fast)]',
                    isActive ? 'text-text' : 'text-muted hover:text-text',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <span
                      className={cn(
                        'grid size-control-sm shrink-0 place-items-center rounded-full transition-colors duration-[var(--dur-fast)]',
                        isActive ? 'bg-accent-soft' : 'group-hover:bg-bg-hover',
                      )}
                    >
                      <Icon size={18} aria-hidden="true" />
                    </span>
                    <span
                      className={cn(
                        'max-w-full truncate',
                        isActive ? 'font-medium' : 'font-normal',
                      )}
                    >
                      {item.label}
                    </span>
                  </>
                )}
              </NavLink>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
