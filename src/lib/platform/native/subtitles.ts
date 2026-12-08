import { AppError } from '@/lib/errors';
import { SubtitleProxy, type SubtitleCredentials } from '@/lib/subtitles/proxy';
import type { SecretsAdapter, SubtitlesAdapter } from '../types';

/**
 * The Android subtitle adapter. It runs in the renderer because the native
 * fetch shim already bypasses WebView CORS and applies the bridge timeouts;
 * keys still come from the encrypted secret store on every call rather than
 * being copied into query state.
 */

function envKey(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

const builtinOpenSubtitlesKey = envKey(import.meta.env.VELA_OPENSUBTITLES_API_KEY);
const builtinWyzieKey = envKey(import.meta.env.VELA_WYZIE_API_KEY);

export interface NativeSubtitlesOptions {
  secrets: SecretsAdapter;
  /** Test seam; production uses the bridge-backed global fetch. */
  fetch?: typeof fetch | undefined;
  /** Test seam; production inlines the build credentials. */
  builtinOpenSubtitlesKey?: string | null | undefined;
  builtinWyzieKey?: string | null | undefined;
}

export function createNativeSubtitles(options: NativeSubtitlesOptions): SubtitlesAdapter {
  const builtinOpen =
    options.builtinOpenSubtitlesKey === undefined
      ? builtinOpenSubtitlesKey
      : options.builtinOpenSubtitlesKey;
  const builtinWyzie =
    options.builtinWyzieKey === undefined ? builtinWyzieKey : options.builtinWyzieKey;

  const readCredentials = async (): Promise<SubtitleCredentials> => {
    const [openStored, username, password, wyzieStored] = await Promise.all([
      options.secrets.get('OpenSubtitlesApiKey'),
      options.secrets.get('OpenSubtitlesUsername'),
      options.secrets.get('OpenSubtitlesPassword'),
      options.secrets.get('WyzieApiKey'),
    ]);

    const storedOpen = openStored?.trim() || null;
    const storedWyzie = wyzieStored?.trim() || null;
    const accountUser = username?.trim() ?? '';
    const account = accountUser && password ? { username: accountUser, password } : null;

    return {
      openSubtitles: {
        key: storedOpen ?? builtinOpen,
        builtin: storedOpen === null && builtinOpen !== null,
        account,
      },
      wyzie: {
        key: storedWyzie ?? builtinWyzie,
        builtin: storedWyzie === null && builtinWyzie !== null,
      },
    };
  };

  const proxy = new SubtitleProxy({
    // Bind at call time so a test can replace the shim after construction.
    fetch: (...args) => (options.fetch ?? globalThis.fetch)(...args),
    userAgent: 'Vela Mobile',
    credentials: readCredentials,
    fail: (code, message, retryAfter) => new AppError(code, message, retryAfter),
  });

  return {
    status: () => proxy.status(),
    search: (request) => proxy.search(request),
    download: (request) => proxy.download(request),
    validateAccount: (username, password) => proxy.validateAccount(username, password),
    validateWyzieKey: (key) => proxy.validateWyzieKey(key),
  };
}
