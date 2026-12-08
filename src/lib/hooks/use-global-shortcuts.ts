import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useUiStore } from '@/lib/stores/ui';

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

function hasOpenDialog(): boolean {
  return document.querySelector('[role="dialog"][data-state="open"]') !== null;
}

/** App-wide shortcuts. Player-specific bindings live in the player route. */
export function useGlobalShortcuts(): void {
  const navigate = useNavigate();
  const setPaletteOpen = useUiStore((state) => state.setPaletteOpen);
  const setShortcutsOpen = useUiStore((state) => state.setShortcutsOpen);

  useEffect(() => {
    let gPressedAt = 0;

    function onKeyDown(event: KeyboardEvent): void {
      const key = event.key.toLowerCase();
      const modifier = event.metaKey || event.ctrlKey;

      if (modifier && key === 'k') {
        event.preventDefault();
        if (!hasOpenDialog()) setPaletteOpen(true);
        return;
      }
      if (isTypingTarget(event.target)) return;

      if (event.key === '/' && !hasOpenDialog()) {
        event.preventDefault();
        setPaletteOpen(true);
        return;
      }
      if (event.key === '?' && !hasOpenDialog()) {
        event.preventDefault();
        setShortcutsOpen(true);
        return;
      }
      if (key === 'g') {
        gPressedAt = Date.now();
        return;
      }
      if (Date.now() - gPressedAt < 1000) {
        const routes: Record<string, string> = {
          h: '/',
          m: '/movies',
          t: '/tv',
          f: '/free',
          s: '/settings',
          l: '/library',
        };
        const route = routes[key];
        if (route) {
          event.preventDefault();
          navigate(route);
        }
        gPressedAt = 0;
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [navigate, setPaletteOpen, setShortcutsOpen]);
}
