import { builtinTmdbAuth } from '@/lib/api/tmdb/credentials';
import { installBackHandlerBridge } from '@/lib/hooks/use-back-handler';
import { assertSafeExternalUrl } from '@/lib/utils/url';
import type { Platform } from '../types';
import { VelaNative, type VelaNativeBridge } from './bridge';
import { openNativeRepository } from './db';
import { installNativeFetch, setNativeStreamReferer } from './http';
import { createNativePlayer } from './player';
import { NativeSecrets } from './secrets';
import { createNativeSubtitles } from './subtitles';

export interface NativePlatformOptions {
  /** Tests inject a fake bridge; production uses the Capacitor plugin. */
  bridge?: VelaNativeBridge | undefined;
}

/**
 * The Capacitor adapter. It intentionally does not import anything from the
 * Electron adapter: the two shells share the Platform interface and the
 * playback resolvers, not their transport code.
 *
 * Creating the platform replaces `globalThis.fetch` with the native bridge so
 * every existing resolver works without CORS. The shim is installed before the
 * database opens, because a future migration hook may fetch remote content.
 */
export async function createNativePlatform(options: NativePlatformOptions = {}): Promise<Platform> {
  const bridge = options.bridge ?? VelaNative;

  installBackHandlerBridge();
  installNativeFetch(bridge);
  const db = await openNativeRepository(bridge);
  const secrets = new NativeSecrets(bridge);

  return {
    kind: 'native',
    secrets,
    subtitles: createNativeSubtitles({ secrets }),
    metadata: {
      async tmdbStatus() {
        // The mobile build has no privileged key store beyond the renderer's
        // own bundled credential, so it reports the same source as the web
        // preview.
        return { source: builtinTmdbAuth() ? 'builtin' : 'none' };
      },
      async imdbStatus() {
        // The official IMDb layer is desktop-only for now; the fallback keeps
        // ratings invisible instead of showing empty stars.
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
    db,
    streams: {
      async setReferer(server: string | null): Promise<void> {
        setNativeStreamReferer(server);
      },
    },
    player: createNativePlayer(bridge),
    async openExternal(url: string): Promise<void> {
      await bridge.appOpenExternal({ url: assertSafeExternalUrl(url) });
    },
    async dataDir(): Promise<string> {
      const info = await bridge.appDataDir();
      return info.path;
    },
    async setFullscreen(next: boolean): Promise<void> {
      await bridge.appSetFullscreen({ fullscreen: next });
    },
    async setOrientation(orientation): Promise<void> {
      await bridge.appSetOrientation({ orientation });
    },
    async checkUpdate(): Promise<string | null> {
      const info = await bridge.appInfo();
      const result = await bridge.appCheckUpdate({ version: info.version });
      return result.version;
    },
  };
}
