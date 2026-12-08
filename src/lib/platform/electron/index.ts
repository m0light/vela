import type {
  ImdbChartResult,
  ImdbRatingRequest,
  ImdbRatingsMap,
  ImdbStatus,
} from '@/lib/api/imdb/types';
import { createIpcRepository } from '@/lib/db/client';
import type { MediaSummary, MediaType } from '@/lib/types';
import type {
  OnlineSubtitleTrack,
  OpenSubtitlesAccountResult,
  SubtitleDownload,
  SubtitleDownloadRequest,
  SubtitleSearchRequest,
  SubtitlesStatus,
} from '@/lib/subtitles/types';
import { assertSafeExternalUrl } from '@/lib/utils/url';
import type { Platform, TmdbCredentialSource } from '../types';
import { electronIpc } from './ipc';
import { ElectronSecrets } from './secrets';

export function createElectronPlatform(): Platform {
  return {
    kind: 'electron',
    secrets: new ElectronSecrets(),
    metadata: {
      tmdbStatus: () => electronIpc<{ source: TmdbCredentialSource }>('tmdb:status'),
      imdbStatus: () => electronIpc<ImdbStatus>('imdb:status'),
      imdbRatings: (items: ImdbRatingRequest[]) =>
        electronIpc<ImdbRatingsMap>('imdb:ratings', { items }),
      imdbChart: (mediaType: MediaType, page: number) =>
        electronIpc<ImdbChartResult>('imdb:chart', { mediaType, page }),
      imdbSearch: (query: string, includeAdult: boolean, language: string) =>
        electronIpc<MediaSummary[]>('imdb:search', { query, includeAdult, language }),
      imdbRelated: (imdbId: string, includeAdult: boolean, language: string) =>
        electronIpc<MediaSummary[]>('imdb:related', { imdbId, includeAdult, language }),
    },
    db: createIpcRepository((command) => electronIpc<unknown>('db:invoke', { command })),
    streams: {
      async setReferer(server: string | null): Promise<void> {
        await electronIpc<null>('streams:set-referer', { server });
      },
    },
    subtitles: {
      status: () => electronIpc<SubtitlesStatus>('subtitles:status'),
      search: (request: SubtitleSearchRequest) =>
        electronIpc<OnlineSubtitleTrack[]>('subtitles:search', { request }),
      download: (request: SubtitleDownloadRequest) =>
        electronIpc<SubtitleDownload>('subtitles:download', { request }),
      validateAccount: (username: string, password: string) =>
        electronIpc<OpenSubtitlesAccountResult>('subtitles:test-account', {
          username,
          password,
        }),
      validateWyzieKey: (key: string) => electronIpc<boolean>('subtitles:test-key', { key }),
    },
    async openExternal(url: string): Promise<void> {
      await electronIpc<null>('app:open-external', { url: assertSafeExternalUrl(url) });
    },
    async dataDir(): Promise<string> {
      return electronIpc<string>('app:data-dir');
    },
    async setFullscreen(next: boolean): Promise<void> {
      await electronIpc<null>('app:set-fullscreen', { fullscreen: next });
    },
    async checkUpdate(): Promise<string | null> {
      return electronIpc<string | null>('update:check');
    },
  };
}
