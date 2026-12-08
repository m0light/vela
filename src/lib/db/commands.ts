import { z } from 'zod';
import {
  LIBRARY_STATUSES,
  LIBRARY_STATUS_SOURCES,
  type CachedSubtitleTrack,
  type HistoryRow,
  type LibraryItem,
  type Profile,
  type ProgressRow,
  type RatingRow,
  type SubtitlePreference,
  type SubtitleSyncRow,
} from './types';

/**
 * The wire contract between the renderer repository client and the SQLite
 * repository in the main process. One command per Repository method: no SQL
 * text crosses the IPC seam and every argument is validated on arrival.
 */

const mediaType = z.enum(['movie', 'tv']);
const libraryStatus = z.enum(LIBRARY_STATUSES);
const libraryStatusSource = z.enum(LIBRARY_STATUS_SOURCES);

const newProfile = z.object({
  name: z.string(),
  avatar: z.string().optional(),
  isKids: z.boolean().optional(),
});

const profilePatch = z.object({
  name: z.string().optional(),
  avatar: z.string().optional(),
  isKids: z.boolean().optional(),
});

const newLibraryItem = z.object({
  profileId: z.number().int(),
  mediaType,
  tmdbId: z.number().int(),
  title: z.string(),
  posterPath: z.string().nullable().optional(),
  status: libraryStatus.optional(),
  statusSource: libraryStatusSource.optional(),
});

const libraryStatusInput = z.object({
  profileId: z.number().int(),
  mediaType,
  tmdbId: z.number().int(),
  title: z.string(),
  posterPath: z.string().nullable().optional(),
  status: libraryStatus,
  source: libraryStatusSource,
});

const ratingInput = z.object({
  profileId: z.number().int(),
  mediaType,
  tmdbId: z.number().int(),
  value: z.union([z.literal(-1), z.literal(1)]),
});

const progressInput = z.object({
  profileId: z.number().int(),
  mediaType,
  tmdbId: z.number().int(),
  season: z.number().int(),
  episode: z.number().int(),
  positionSeconds: z.number().finite(),
  durationSeconds: z.number().finite(),
});

const newHistoryRow = z.object({
  profileId: z.number().int(),
  mediaType,
  tmdbId: z.number().int(),
  season: z.number().int(),
  episode: z.number().int(),
  sourceId: z.string(),
});

const cachedSubtitleTrack = z.object({
  trackId: z.string(),
  provider: z.enum(['opensubtitles', 'wyzie']),
  sourceId: z.string(),
  language: z.string(),
  label: z.string(),
  release: z.string().nullable(),
  hearingImpaired: z.boolean(),
  downloadCount: z.number().int(),
  format: z.string().nullable(),
  cues: z.array(
    z.object({
      start: z.number().finite(),
      end: z.number().finite(),
      text: z.string(),
    }),
  ),
});

export const repositoryCommandSchema = z.discriminatedUnion('method', [
  z.object({ method: z.literal('profiles.list'), args: z.tuple([]) }),
  z.object({ method: z.literal('profiles.create'), args: z.tuple([newProfile]) }),
  z.object({
    method: z.literal('profiles.update'),
    args: z.tuple([z.number().int(), profilePatch]),
  }),
  z.object({ method: z.literal('profiles.remove'), args: z.tuple([z.number().int()]) }),

  z.object({ method: z.literal('settings.get'), args: z.tuple([z.string()]) }),
  z.object({ method: z.literal('settings.getAll'), args: z.tuple([]) }),
  z.object({ method: z.literal('settings.set'), args: z.tuple([z.string(), z.string()]) }),
  z.object({
    method: z.literal('settings.setMany'),
    args: z.tuple([z.record(z.string(), z.string())]),
  }),

  z.object({ method: z.literal('library.list'), args: z.tuple([z.number().int()]) }),
  z.object({ method: z.literal('library.add'), args: z.tuple([newLibraryItem]) }),
  z.object({ method: z.literal('library.setStatus'), args: z.tuple([libraryStatusInput]) }),
  z.object({
    method: z.literal('library.remove'),
    args: z.tuple([z.number().int(), mediaType, z.number().int()]),
  }),

  z.object({ method: z.literal('ratings.list'), args: z.tuple([z.number().int()]) }),
  z.object({
    method: z.literal('ratings.get'),
    args: z.tuple([z.number().int(), mediaType, z.number().int()]),
  }),
  z.object({ method: z.literal('ratings.set'), args: z.tuple([ratingInput]) }),
  z.object({
    method: z.literal('ratings.remove'),
    args: z.tuple([z.number().int(), mediaType, z.number().int()]),
  }),

  z.object({ method: z.literal('progress.list'), args: z.tuple([z.number().int()]) }),
  z.object({ method: z.literal('progress.upsert'), args: z.tuple([progressInput]) }),
  z.object({
    method: z.literal('progress.remove'),
    args: z.tuple([
      z.number().int(),
      mediaType,
      z.number().int(),
      z.number().int(),
      z.number().int(),
    ]),
  }),

  z.object({
    method: z.literal('history.list'),
    args: z.tuple([z.number().int(), z.number().int().optional()]),
  }),
  z.object({ method: z.literal('history.add'), args: z.tuple([newHistoryRow]) }),
  z.object({ method: z.literal('history.clear'), args: z.tuple([z.number().int()]) }),

  z.object({ method: z.literal('metadataCache.get'), args: z.tuple([z.string()]) }),
  z.object({
    method: z.literal('metadataCache.set'),
    args: z.tuple([z.string(), z.string(), z.number().finite()]),
  }),
  z.object({ method: z.literal('metadataCache.clearAll'), args: z.tuple([]) }),

  z.object({
    method: z.literal('subtitles.getPreference'),
    args: z.tuple([z.string(), z.string()]),
  }),
  z.object({
    method: z.literal('subtitles.setPreference'),
    args: z.tuple([z.string(), z.string(), z.string().nullable()]),
  }),
  z.object({
    method: z.literal('subtitles.listSync'),
    args: z.tuple([z.string(), z.string()]),
  }),
  z.object({
    method: z.literal('subtitles.setSync'),
    args: z.tuple([z.string(), z.string(), z.string(), z.number().int()]),
  }),
  z.object({
    method: z.literal('subtitles.getCachedTrack'),
    args: z.tuple([z.string()]),
  }),
  z.object({
    method: z.literal('subtitles.putCachedTrack'),
    args: z.tuple([cachedSubtitleTrack]),
  }),
]);

export type RepositoryCommand = z.infer<typeof repositoryCommandSchema>;

/** What each command resolves to, so the client can stay typed end to end. */
export interface RepositoryResults {
  'profiles.list': Profile[];
  'profiles.create': Profile;
  'profiles.update': Profile;
  'profiles.remove': void;
  'settings.get': string | null;
  'settings.getAll': Record<string, string>;
  'settings.set': void;
  'settings.setMany': void;
  'library.list': LibraryItem[];
  'library.add': LibraryItem;
  'library.setStatus': void;
  'library.remove': void;
  'ratings.list': RatingRow[];
  'ratings.get': RatingRow | null;
  'ratings.set': void;
  'ratings.remove': void;
  'progress.list': ProgressRow[];
  'progress.upsert': void;
  'progress.remove': void;
  'history.list': HistoryRow[];
  'history.add': void;
  'history.clear': void;
  'metadataCache.get': string | null;
  'metadataCache.set': void;
  'metadataCache.clearAll': void;
  'subtitles.getPreference': SubtitlePreference | null;
  'subtitles.setPreference': void;
  'subtitles.listSync': SubtitleSyncRow[];
  'subtitles.setSync': void;
  'subtitles.getCachedTrack': CachedSubtitleTrack | null;
  'subtitles.putCachedTrack': void;
}
