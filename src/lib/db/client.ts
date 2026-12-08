import type { RepositoryCommand, RepositoryResults } from './commands';
import type { Repository } from './types';

export type RepositoryTransport = (command: RepositoryCommand) => Promise<unknown>;

async function invoke<C extends RepositoryCommand>(
  command: C,
  transport: RepositoryTransport,
): Promise<RepositoryResults[C['method']]> {
  return (await transport(command)) as RepositoryResults[C['method']];
}

/**
 * Renderer-side adapter. The SQL, migrations and row codecs live in the main
 * process (`electron/repository.ts`); this file only names operations. The
 * platform shell supplies the transport, so this module never touches the
 * desktop bridge itself.
 */
export function createIpcRepository(transport: RepositoryTransport): Repository {
  const run = <C extends RepositoryCommand>(command: C) => invoke(command, transport);

  return {
    profiles: {
      list: () => run({ method: 'profiles.list', args: [] }),
      create: (input) => run({ method: 'profiles.create', args: [input] }),
      update: (id, patch) => run({ method: 'profiles.update', args: [id, patch] }),
      remove: (id) => run({ method: 'profiles.remove', args: [id] }),
    },
    settings: {
      get: (key) => run({ method: 'settings.get', args: [key] }),
      getAll: () => run({ method: 'settings.getAll', args: [] }),
      set: (key, value) => run({ method: 'settings.set', args: [key, value] }),
      setMany: (values) => run({ method: 'settings.setMany', args: [values] }),
    },
    library: {
      list: (profileId) => run({ method: 'library.list', args: [profileId] }),
      add: (item) => run({ method: 'library.add', args: [item] }),
      setStatus: (input) => run({ method: 'library.setStatus', args: [input] }),
      remove: (profileId, mediaType, tmdbId) =>
        run({ method: 'library.remove', args: [profileId, mediaType, tmdbId] }),
    },
    ratings: {
      list: (profileId) => run({ method: 'ratings.list', args: [profileId] }),
      get: (profileId, mediaType, tmdbId) =>
        run({ method: 'ratings.get', args: [profileId, mediaType, tmdbId] }),
      set: (row) => run({ method: 'ratings.set', args: [row] }),
      remove: (profileId, mediaType, tmdbId) =>
        run({ method: 'ratings.remove', args: [profileId, mediaType, tmdbId] }),
    },
    progress: {
      list: (profileId) => run({ method: 'progress.list', args: [profileId] }),
      upsert: (input) => run({ method: 'progress.upsert', args: [input] }),
      remove: (profileId, mediaType, tmdbId, season, episode) =>
        run({ method: 'progress.remove', args: [profileId, mediaType, tmdbId, season, episode] }),
    },
    history: {
      list: (profileId, limit) => run({ method: 'history.list', args: [profileId, limit] }),
      add: (row) => run({ method: 'history.add', args: [row] }),
      clear: (profileId) => run({ method: 'history.clear', args: [profileId] }),
    },
    metadataCache: {
      get: (key) => run({ method: 'metadataCache.get', args: [key] }),
      set: (key, value, expiresAt) =>
        run({ method: 'metadataCache.set', args: [key, value, expiresAt] }),
      clearAll: () => run({ method: 'metadataCache.clearAll', args: [] }),
    },
    subtitles: {
      getPreference: (mediaKey, sourceKey) =>
        run({ method: 'subtitles.getPreference', args: [mediaKey, sourceKey] }),
      setPreference: (mediaKey, sourceKey, trackId) =>
        run({ method: 'subtitles.setPreference', args: [mediaKey, sourceKey, trackId] }),
      listSync: (mediaKey, sourceKey) =>
        run({ method: 'subtitles.listSync', args: [mediaKey, sourceKey] }),
      setSync: (mediaKey, sourceKey, trackId, offsetMs) =>
        run({ method: 'subtitles.setSync', args: [mediaKey, sourceKey, trackId, offsetMs] }),
      getCachedTrack: (trackId) => run({ method: 'subtitles.getCachedTrack', args: [trackId] }),
      putCachedTrack: (track) => run({ method: 'subtitles.putCachedTrack', args: [track] }),
    },
  };
}
