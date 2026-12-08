import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { Menu } from 'lucide-react';
import { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { IconButton } from '@/components/ui/icon-button';
import { appLanguageDirection, getAppLanguage } from '@/lib/i18n';
import { strings } from '@/lib/strings';
import { cn } from '@/lib/utils/cn';
import type { NavItem } from './navigation';

function isCurrent(pathname: string, to: string): boolean {
  return to === '/' ? pathname === '/' : pathname === to || pathname.startsWith(`${to}/`);
}

/**
 * The Dock hides the desktop links below `md`; this menu keeps every
 * destination reachable without adding a second bar under the capsule.
 */
export function NavMenu({ items }: { items: readonly NavItem[] }): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const dir = appLanguageDirection(getAppLanguage());

  return (
    <DropdownMenu.Root open={open} onOpenChange={setOpen} dir={dir}>
      <DropdownMenu.Trigger asChild>
        <IconButton
          aria-label={strings.nav.primary}
          icon={<Menu aria-hidden="true" size={17} />}
          className="text-muted md:hidden"
        />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="center"
          side="top"
          sideOffset={10}
          aria-label={strings.nav.primary}
          className="menu-enter z-tooltip min-w-48 rounded-xl border border-border bg-surface p-1.5 shadow-pop"
        >
          {items.map((item) => {
            const Icon = item.icon;
            const active = isCurrent(pathname, item.to);
            return (
              <DropdownMenu.Item key={item.to} asChild onSelect={() => setOpen(false)}>
                <NavLink
                  to={item.to}
                  end={item.to === '/'}
                  onClick={() => setOpen(false)}
                  className={cn(
                    'flex h-10 cursor-pointer items-center gap-2.5 rounded-full px-3 text-small outline-none',
                    'transition-colors duration-[var(--dur-fast)] data-[highlighted]:bg-bg-hover data-[highlighted]:text-text',
                    active ? 'text-text' : 'text-muted',
                  )}
                >
                  <Icon size={16} aria-hidden="true" />
                  <span className="flex-1">{item.label}</span>
                  {active ? (
                    <span aria-hidden="true" className="size-1.5 rounded-full bg-accent" />
                  ) : null}
                </NavLink>
              </DropdownMenu.Item>
            );
          })}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
