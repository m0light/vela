import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, type RenderOptions } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import type { ImdbChartResult, ImdbRatingRequest, ImdbRatingsMap } from '@/lib/api/imdb/types';
import { MemoryRepository } from '@/lib/db/memory';
import { createQueryClient } from '@/lib/query/client';
import { PlatformProvider } from '@/lib/platform/provider';
import type {
  Platform,
  PlayerAdapter,
  SecretKey,
  SubtitlesAdapter,
  TmdbCredentialSource,
} from '@/lib/platform/types';
import { ProfileProvider } from '@/lib/profile/provider';
import { ThemeProvider } from '@/lib/theme/ThemeProvider';
import type { MediaSummary } from '@/lib/types';

class TestSecrets {
  private readonly values = new Map<SecretKey, string>();
  async get(key: SecretKey): Promise<string | null> {
    return this.values.get(key) ?? null;
  }
  async exists(key: SecretKey): Promise<boolean> {
    return this.values.has(key);
  }
  async set(key: SecretKey, value: string): Promise<void> {
    this.values.set(key, value);
  }
  async delete(key: SecretKey): Promise<void> {
    this.values.delete(key);
  }
}

export interface TestPlatformOptions {
  tmdbSource?: TmdbCredentialSource;
  imdbConfigured?: boolean;
  imdbRatings?: (items: ImdbRatingRequest[]) => Promise<ImdbRatingsMap> | ImdbRatingsMap;
  imdbChart?: (
    mediaType: 'movie' | 'tv',
    page: number,
  ) => Promise<ImdbChartResult> | ImdbChartResult;
  imdbSearch?: (
    query: string,
    includeAdult: boolean,
    language: string,
  ) => Promise<MediaSummary[]> | MediaSummary[];
  imdbRelated?: (
    imdbId: string,
    includeAdult: boolean,
    language: string,
  ) => Promise<MediaSummary[]> | MediaSummary[];
  subtitles?: SubtitlesAdapter;
  player?: PlayerAdapter;
}

export function createTestPlatform(options: TestPlatformOptions = {}): Platform {
  const tmdbSource = options.tmdbSource ?? 'none';
  const imdbConfigured = options.imdbConfigured ?? false;
  return {
    kind: 'web',
    secrets: new TestSecrets(),
    metadata: {
      async tmdbStatus() {
        return { source: tmdbSource };
      },
      async imdbStatus() {
        return { configured: imdbConfigured, source: imdbConfigured ? 'builtin' : 'none' };
      },
      async imdbRatings(items: ImdbRatingRequest[]) {
        return options.imdbRatings ? await options.imdbRatings(items) : {};
      },
      async imdbChart(mediaType: 'movie' | 'tv', page: number) {
        return options.imdbChart
          ? await options.imdbChart(mediaType, page)
          : {
              items: [],
              fetchedAt: null,
              source: 'none' as const,
              page,
              hasMore: false,
            };
      },
      async imdbSearch(query: string, includeAdult: boolean, language: string) {
        return options.imdbSearch ? await options.imdbSearch(query, includeAdult, language) : [];
      },
      async imdbRelated(imdbId: string, includeAdult: boolean, language: string) {
        return options.imdbRelated ? await options.imdbRelated(imdbId, includeAdult, language) : [];
      },
    },
    db: new MemoryRepository(),
    ...(options.subtitles ? { subtitles: options.subtitles } : {}),
    ...(options.player ? { player: options.player } : {}),
    async openExternal(): Promise<void> {},
    async dataDir() {
      return 'test';
    },
  };
}

interface Options extends Omit<RenderOptions, 'wrapper'> {
  platform?: Platform;
  route?: string;
}

export function renderWithProviders(ui: ReactElement, options: Options = {}) {
  const { platform = createTestPlatform(), route = '/', ...rest } = options;
  const queryClient = queryClientFactory();
  function Wrapper({ children }: { children: ReactNode }): React.JSX.Element {
    return (
      <QueryClientProvider client={queryClient}>
        <PlatformProvider platform={platform}>
          <ThemeProvider>
            <ProfileProvider>
              <MemoryRouter initialEntries={[route]}>{children}</MemoryRouter>
            </ProfileProvider>
          </ThemeProvider>
        </PlatformProvider>
      </QueryClientProvider>
    );
  }
  return { ...render(ui, { wrapper: Wrapper, ...rest }), platform, queryClient };
}

function queryClientFactory(): QueryClient {
  return createQueryClient();
}
