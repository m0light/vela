import { strings } from '@/lib/strings';

/** `+0.1 s`, `−1.0 s` or `0.0 s`; shared by the subtitle menu and the player HUD. */
export function formatSubtitleOffset(ms: number): string {
  const seconds = Math.abs(ms) < 50 ? 0 : ms / 1000;
  const sign = seconds > 0 ? '+' : seconds < 0 ? '−' : '';
  return `${sign}${Math.abs(seconds).toFixed(1)} ${strings.subtitles.secondsUnit}`;
}
