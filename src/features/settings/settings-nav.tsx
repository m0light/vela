import {
  Captions,
  Globe2,
  Monitor,
  Palette,
  Play,
  Plug,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { strings } from '@/lib/strings';
import { cn } from '@/lib/utils/cn';

export const SETTINGS_SECTION_IDS = [
  'playback',
  'subtitles',
  'appearance',
  'region',
  'services',
  'profiles',
  'device',
] as const;

export type SettingsSectionId = (typeof SETTINGS_SECTION_IDS)[number];

interface SettingsSectionMeta {
  id: SettingsSectionId;
  label: string;
  /** Narrow-screen label; the long label needs the desktop rail width. */
  shortLabel: string;
  icon: LucideIcon;
}

/** Built per render so labels follow the interface language. */
export function settingsSections(): readonly SettingsSectionMeta[] {
  return [
    {
      id: 'playback',
      label: strings.settings.nav.playback,
      shortLabel: strings.settings.sections.playback,
      icon: Play,
    },
    {
      id: 'subtitles',
      label: strings.settings.nav.subtitles,
      shortLabel: strings.settings.sections.subtitles,
      icon: Captions,
    },
    {
      id: 'appearance',
      label: strings.settings.nav.appearance,
      shortLabel: strings.settings.sections.appearance,
      icon: Palette,
    },
    {
      id: 'region',
      label: strings.settings.nav.region,
      shortLabel: strings.settings.sections.region,
      icon: Globe2,
    },
    {
      id: 'services',
      label: strings.settings.nav.services,
      shortLabel: strings.settings.sections.services,
      icon: Plug,
    },
    {
      id: 'profiles',
      label: strings.settings.nav.profiles,
      shortLabel: strings.settings.sections.profiles,
      icon: Users,
    },
    {
      id: 'device',
      label: strings.settings.nav.device,
      shortLabel: strings.settings.sections.device,
      icon: Monitor,
    },
  ];
}

/** Old `?tab=` links keep working and resolve to the section that absorbed them. */
const LEGACY_SECTION_MAP: Record<string, SettingsSectionId> = {
  playback: 'playback',
  watching: 'playback',
  subtitles: 'subtitles',
  appearance: 'appearance',
  region: 'region',
  general: 'region',
  services: 'services',
  connections: 'services',
  profiles: 'profiles',
  device: 'device',
  data: 'device',
  about: 'device',
};

export const DEFAULT_SETTINGS_SECTION: SettingsSectionId = 'playback';

export function resolveSettingsSection(value: string | null | undefined): SettingsSectionId {
  if (!value) return DEFAULT_SETTINGS_SECTION;
  return LEGACY_SECTION_MAP[value] ?? DEFAULT_SETTINGS_SECTION;
}

export function settingsSectionLabel(section: SettingsSectionId): string {
  return settingsSections().find((entry) => entry.id === section)?.label ?? section;
}

export function SettingsNav({
  active,
  className,
}: {
  active: SettingsSectionId;
  className?: string | undefined;
}): React.JSX.Element {
  const navRef = useRef<HTMLElement>(null);
  const activeRef = useRef<HTMLAnchorElement>(null);

  // Keep the current section visible in the horizontally scrolling rail on
  // narrow screens, even when the screen was opened from a deep link. Only the
  // rail scrolls; the page position and focus stay where they are.
  useEffect(() => {
    const nav = navRef.current;
    const link = activeRef.current;
    if (!nav || !link || nav.scrollWidth <= nav.clientWidth) return;

    // Compare viewport rectangles so the fix works in both LTR and RTL.
    const padding = 12;
    const navRect = nav.getBoundingClientRect();
    const linkRect = link.getBoundingClientRect();
    if (linkRect.left < navRect.left) {
      nav.scrollBy({ left: linkRect.left - navRect.left - padding });
    } else if (linkRect.right > navRect.right) {
      nav.scrollBy({ left: linkRect.right - navRect.right + padding });
    }
  }, [active]);

  return (
    <div className="relative lg:static">
      <nav
        ref={navRef}
        aria-label={strings.settings.navLabel}
        className={cn(
          'no-scrollbar relative flex gap-6 overflow-x-auto pb-1',
          'lg:flex-col lg:gap-0.5 lg:overflow-visible lg:pb-0',
          className,
        )}
      >
        {settingsSections().map((section) => {
          const Icon = section.icon;
          const current = section.id === active;

          return (
            <Link
              key={section.id}
              ref={current ? activeRef : undefined}
              to={`?tab=${section.id}`}
              aria-label={section.label}
              aria-current={current ? 'page' : undefined}
              className={cn(
                'group relative flex min-h-control-md shrink-0 items-center gap-3 rounded-md py-2 text-small whitespace-nowrap',
                'transition-colors duration-[var(--dur-fast)]',
                'lg:-mx-3 lg:w-[calc(100%+var(--space-6))] lg:px-3',
                current
                  ? 'font-semibold text-text'
                  : 'font-medium text-muted hover:bg-bg-elevated hover:text-text',
              )}
            >
              <Icon
                size={16}
                strokeWidth={1.75}
                aria-hidden="true"
                className={cn(
                  'shrink-0 transition-colors',
                  current ? 'text-text' : 'text-faint group-hover:text-muted',
                )}
              />
              <span className="truncate lg:hidden">{section.shortLabel}</span>
              <span className="hidden truncate lg:inline">{section.label}</span>
              <span
                aria-hidden="true"
                className={cn(
                  'absolute inset-x-0 -bottom-px h-px bg-text transition-opacity duration-[var(--dur-base)] lg:hidden',
                  current ? 'opacity-100' : 'opacity-0',
                )}
              />
            </Link>
          );
        })}
      </nav>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 end-0 w-10 bg-gradient-to-l from-surface to-transparent lg:hidden rtl:bg-gradient-to-r"
      />
    </div>
  );
}
