import { Check, Monitor, Moon, Sun, type LucideIcon } from 'lucide-react';
import { THEMES, type Settings } from '@/lib/settings/schema';
import { useSettings } from '@/lib/settings/use-settings';
import { strings } from '@/lib/strings';
import { cn } from '@/lib/utils/cn';
import { SettingsToggleRow } from '../settings-controls';
import { SettingsGroup, SettingsSection } from '../settings-layout';
import { useSettingsChange } from '../use-settings-change';

const THEME_ICONS: Record<Settings['theme'], LucideIcon> = {
  light: Sun,
  dark: Moon,
  system: Monitor,
};

export function AppearanceSection(): React.JSX.Element {
  const { settings } = useSettings();
  const change = useSettingsChange();

  return (
    <SettingsSection
      id="appearance"
      title={strings.settings.nav.appearance}
      description={strings.settings.sectionDescriptions.appearance}
    >
      <SettingsGroup title={strings.settings.groups.interface}>
        <div className="py-4 sm:py-5">
          <p className="body-strong text-text">{strings.settings.theme}</p>
          <p className="mt-1 max-w-reading text-caption leading-5 text-muted">
            {strings.settings.themeHint}
          </p>
          <div
            role="group"
            aria-label={strings.settings.theme}
            className="mt-3 grid divide-y divide-border border-y border-border sm:grid-cols-3 sm:divide-x sm:divide-y-0"
          >
            {THEMES.map(([id, name]) => {
              const selected = settings.theme === id;
              const Icon = THEME_ICONS[id];

              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => change('theme', id)}
                  className={cn(
                    'flex items-center gap-2.5 px-1 py-3 text-left sm:px-4',
                    'transition-colors duration-[var(--dur-fast)]',
                    selected ? 'text-text' : 'text-muted hover:bg-bg-elevated hover:text-text',
                  )}
                >
                  <Icon
                    size={17}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className={selected ? 'shrink-0 text-text' : 'shrink-0 text-faint'}
                  />
                  <span className="text-small font-strong">{name}</span>
                  {selected ? (
                    <Check size={14} aria-hidden="true" className="ms-auto shrink-0" />
                  ) : null}
                </button>
              );
            })}
          </div>
          {settings.theme === 'system' ? (
            <p className="mt-2 text-caption text-faint">{strings.settings.themeSystemHint}</p>
          ) : null}
        </div>
        <SettingsToggleRow
          label={strings.settings.reduceMotion}
          hint={strings.settings.reduceMotionHint}
          checked={settings.reduceMotion}
          onChange={(value) => change('reduceMotion', value)}
        />
      </SettingsGroup>
    </SettingsSection>
  );
}
