import { app, type BrowserWindow } from 'electron';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { log } from './log';

interface Bounds {
  width: number;
  height: number;
  maximized: boolean;
}

const DEFAULT: Bounds = { width: 1440, height: 900, maximized: false };

function statePath(): string {
  return join(app.getPath('userData'), 'window-state.json');
}

export function readWindowState(): Bounds {
  try {
    const parsed: unknown = JSON.parse(readFileSync(statePath(), 'utf8'));
    if (typeof parsed !== 'object' || parsed === null) return DEFAULT;
    const value = parsed as Partial<Bounds>;
    return {
      width: typeof value.width === 'number' && value.width >= 1024 ? value.width : DEFAULT.width,
      height: typeof value.height === 'number' && value.height >= 640 ? value.height : DEFAULT.height,
      maximized: value.maximized === true,
    };
  } catch {
    return DEFAULT;
  }
}

/**
 * Only size is restored, never position: a window remembered on a monitor that
 * is no longer attached would otherwise open off-screen.
 */
export function trackWindowState(window: BrowserWindow): void {
  const save = (): void => {
    if (window.isDestroyed()) return;
    const bounds = window.getNormalBounds();
    const next: Bounds = {
      width: bounds.width,
      height: bounds.height,
      maximized: window.isMaximized(),
    };
    try {
      writeFileSync(statePath(), JSON.stringify(next), 'utf8');
    } catch (error) {
      log.warn('could not persist window state', error);
    }
  };

  window.on('resize', save);
  window.on('close', save);
}
