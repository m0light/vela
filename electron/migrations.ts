import initialSchema from '../migrations/0001_init.sql';
import defaultProfile from '../migrations/0002_default_profile.sql';
import isoTimestamps from '../migrations/0003_iso_timestamps.sql';
import libraryStatus from '../migrations/0004_library_status.sql';
import subtitleSync from '../migrations/0005_subtitle_sync.sql';
import type { Migration } from './migrate';

/** The single migration registry; the contract suite applies this same list. */
export const MIGRATIONS: readonly Migration[] = [
  { version: 1, description: 'create initial schema', sql: initialSchema },
  { version: 2, description: 'insert default profile', sql: defaultProfile },
  { version: 3, description: 'normalise timestamps to ISO-8601', sql: isoTimestamps },
  { version: 4, description: 'turn the watchlist into a status-aware library', sql: libraryStatus },
  { version: 5, description: 'remember subtitle sync profiles and cached cues', sql: subtitleSync },
];
