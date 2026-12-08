import type { ProgressRow } from '@/lib/db/types';

/**
 * Resume only in the useful middle of a title: the first 30s are previews and
 * the final minute is credits. Shared by movie and episode playback.
 */
export function resumeAt(progress: ProgressRow | undefined, duration: number): number {
  if (!progress) return 0;
  if (progress.positionSeconds < 30) return 0;
  if (progress.durationSeconds > 0 && progress.positionSeconds > progress.durationSeconds - 60)
    return 0;
  if (duration > 0 && progress.positionSeconds > duration - 60) return 0;
  return progress.positionSeconds;
}

export function isComplete(positionSeconds: number, durationSeconds: number): boolean {
  return durationSeconds > 0 && positionSeconds / durationSeconds >= 0.95;
}

export function shouldSaveProgress(positionSeconds: number, durationSeconds: number): boolean {
  return (
    durationSeconds <= 0 || (positionSeconds > 0 && !isComplete(positionSeconds, durationSeconds))
  );
}
