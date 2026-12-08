import type { LibraryStatus } from '@/lib/db/types';

/**
 * A status is a claim about a title, not a progress fact. Playback may promote
 * a planned title to watching, but it must never pull a title out of finished
 * or dropped: those are deliberate decisions.
 */
export function statusAfterPlayback(
  status: LibraryStatus | null | undefined,
): LibraryStatus | null {
  if (status === 'completed' || status === 'dropped') return null;
  return 'watching';
}

/**
 * Continue is for titles the viewer is actively working through. Planned
 * titles wait in My List, and finished or dropped titles stay out of the rail.
 */
export function isContinueStatus(status: LibraryStatus | null | undefined): boolean {
  return status === undefined || status === null || status === 'watching';
}

/** Finished and dropped titles keep their progress but lose the shelf promise. */
export function isDormantStatus(status: LibraryStatus | null | undefined): boolean {
  return status === 'completed' || status === 'dropped';
}
