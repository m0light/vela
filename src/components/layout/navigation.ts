import { Bookmark, Clapperboard, House, Sparkles, Tv } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { strings } from '@/lib/strings';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
}

/** Resolved per render so labels follow an interface-language change. */
export function primaryNav(): NavItem[] {
  return [
    { to: '/', label: strings.nav.home, icon: House },
    { to: '/movies', label: strings.nav.movies, icon: Clapperboard },
    { to: '/tv', label: strings.nav.tv, icon: Tv },
    { to: '/anime', label: strings.nav.anime, icon: Sparkles },
    { to: '/library', label: strings.nav.library, icon: Bookmark },
  ];
}
