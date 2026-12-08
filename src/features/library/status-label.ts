import { strings } from '@/lib/strings';
import type { LibraryStatus } from '@/lib/db/types';
import type { MediaType } from '@/lib/types';

/** The user-facing label for a shelf, adapted to films and series. */
export function libraryStatusLabel(status: LibraryStatus, mediaType: MediaType): string {
  switch (status) {
    case 'planned':
      return strings.library.statuses.planned;
    case 'watching':
      return strings.library.statuses.watching;
    case 'completed':
      return mediaType === 'movie'
        ? strings.library.statuses.completedMovie
        : strings.library.statuses.completedTv;
    case 'dropped':
      return strings.library.statuses.dropped;
  }
}
