import { strings } from '@/lib/strings';

/**
 * How the video is fitted into the player surface.
 *
 * `fit` letterboxes, `fill` stretches to the surface, and `zoom` fills it while
 * cropping the overflow. The native engine maps these to ExoPlayer resize
 * modes; the HTML path maps them to CSS `object-fit`.
 */
export const PLAYER_DISPLAY_MODES = ['fit', 'fill', 'zoom'] as const;

export type PlayerDisplayMode = (typeof PLAYER_DISPLAY_MODES)[number];

export function nextDisplayMode(mode: PlayerDisplayMode): PlayerDisplayMode {
  const index = PLAYER_DISPLAY_MODES.indexOf(mode);
  return PLAYER_DISPLAY_MODES[(index + 1) % PLAYER_DISPLAY_MODES.length] ?? 'fit';
}

export function playerDisplayModeLabel(mode: PlayerDisplayMode): string {
  if (mode === 'fill') return strings.title.displayFill;
  if (mode === 'zoom') return strings.title.displayZoom;
  return strings.title.displayFit;
}

/** CSS `object-fit` for the renderer-owned `<video>`. */
export function displayModeObjectFit(mode: PlayerDisplayMode): 'contain' | 'fill' | 'cover' {
  if (mode === 'fill') return 'fill';
  if (mode === 'zoom') return 'cover';
  return 'contain';
}
