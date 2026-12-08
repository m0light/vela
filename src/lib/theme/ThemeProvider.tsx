import { useEffect, useState, type ReactNode } from 'react';
import { useSettings } from '@/lib/settings/use-settings';

type ResolvedTheme = 'light' | 'dark';

function systemTheme(): ResolvedTheme {
  if (typeof window === 'undefined' || !window.matchMedia) return 'dark';
  return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

/**
 * Applies the chosen theme (light, dark or system) to the document root.
 * Every visual token branches on `data-theme`, so a single attribute switches
 * the whole app without re-rendering components.
 */
export function ThemeProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const { settings } = useSettings();
  const [system, setSystem] = useState<ResolvedTheme>(systemTheme);

  useEffect(() => {
    if (!window.matchMedia) return;
    const query = window.matchMedia('(prefers-color-scheme: light)');
    const onChange = (): void => setSystem(query.matches ? 'light' : 'dark');
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  const resolved: ResolvedTheme = settings.theme === 'system' ? system : settings.theme;

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = resolved;
    root.style.colorScheme = resolved;
    root.classList.toggle('dark', resolved === 'dark');
  }, [resolved]);

  return <>{children}</>;
}

/** Applies the user's reduced-motion preference without re-rendering the tree. */
export function MotionPreference(): null {
  const { settings } = useSettings();
  useEffect(() => {
    document.documentElement.dataset.reduceMotion = settings.reduceMotion ? 'true' : 'false';
  }, [settings.reduceMotion]);
  return null;
}
