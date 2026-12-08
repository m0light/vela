import { useCallback, useEffect, useState } from 'react';
import type { RefObject } from 'react';
import type { Platform } from '@/lib/platform/types';

/**
 * One fullscreen action per platform.
 *
 * Electron and the native shell own a window/activity, so DOM fullscreen would
 * be a second, disagreeing mechanism. The browser preview has no shell API and
 * falls back to the element API.
 */

export interface PlayerFullscreen {
  fullscreen: boolean;
  enter: () => void;
  exit: () => void;
  toggle: () => void;
}

export interface UsePlayerFullscreenOptions {
  platform: Platform;
  elementRef: RefObject<HTMLElement | null>;
}

export function usePlayerFullscreen({
  platform,
  elementRef,
}: UsePlayerFullscreenOptions): PlayerFullscreen {
  const usesShell = platform.setFullscreen !== undefined;
  const [fullscreen, setFullscreen] = useState(false);

  useEffect(() => {
    if (usesShell) return;
    const onChange = (): void => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, [usesShell]);

  const enter = useCallback((): void => {
    setFullscreen(true);
    if (usesShell) {
      const request = platform.setFullscreen?.(true);
      if (request) void request.catch(() => setFullscreen(false));
      return;
    }
    const request = elementRef.current?.requestFullscreen?.();
    if (request) void request.catch(() => setFullscreen(false));
  }, [elementRef, platform, usesShell]);

  const exit = useCallback((): void => {
    setFullscreen(false);
    if (usesShell) {
      const request = platform.setFullscreen?.(false);
      if (request) void request.catch(() => setFullscreen(true));
      return;
    }
    if (document.fullscreenElement && document.exitFullscreen) {
      void document.exitFullscreen().catch(() => undefined);
    }
  }, [platform, usesShell]);

  const toggle = useCallback((): void => {
    if (fullscreen) exit();
    else enter();
  }, [enter, exit, fullscreen]);

  return { fullscreen, enter, exit, toggle };
}
