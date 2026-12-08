import { MemoryRepository } from '@/lib/db/memory';
import { assertSafeExternalUrl } from '@/lib/utils/url';
import { builtinTmdbAuth } from '@/lib/api/tmdb/credentials';
import type { Platform } from '../types';
import { WebSecrets } from './secrets';

export function createWebPlatform(): Platform {
  return {
    kind: 'web',
    secrets: new WebSecrets(),
    metadata: {
      async tmdbStatus() {
        return { source: builtinTmdbAuth() ? 'builtin' : 'none' };
      },
      async imdbStatus() {
        return { configured: false, source: 'none' };
      },
      async imdbRatings() {
        return {};
      },
      async imdbChart(_mediaType, page) {
        return { items: [], fetchedAt: null, source: 'none', page, hasMore: false };
      },
      async imdbSearch() {
        return [];
      },
      async imdbRelated() {
        return [];
      },
    },
    db: new MemoryRepository({ persistKey: 'vela.dev.db' }),
    async openExternal(url: string): Promise<void> {
      window.open(assertSafeExternalUrl(url), '_blank', 'noopener,noreferrer');
    },
    async dataDir(): Promise<string> {
      return 'Browser preview (in-memory)';
    },
  };
}
