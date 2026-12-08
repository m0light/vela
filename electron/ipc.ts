import { app, ipcMain, shell } from 'electron';
import { adblockStatus } from './adblock';
import { getRepository } from './db';
import { CmdError, errors, toPayload } from './errors';
import { isSafeExternalUrl } from './navigation';
import { imdbRatings, imdbStatus } from './imdb';
import { imdbChart } from './imdb-chart';
import { imdbRelated } from './imdb-related';
import { imdbSearch } from './imdb-search';
import { invokeRepository } from './repository';
import {
  SECRET_KEYS,
  deleteSecret,
  isSecretKey,
  readSecret,
  secretExists,
  writeSecret,
} from './secrets';
import { tmdbCheck, tmdbGet, tmdbStatus } from './tmdb';
import { log } from './log';
import { setNativeStreamReferer } from './streams';
import {
  downloadSubtitle,
  searchSubtitles,
  subtitlesStatus,
  testOpenSubtitlesAccount,
  testWyzieKey,
} from './subtitles';
import { getMainWindow, setFullscreen } from './window';

type Args = Record<string, unknown>;

function asRecord(value: unknown): Args {
  return typeof value === 'object' && value !== null ? (value as Args) : {};
}

function asString(value: unknown, field: string): string {
  if (typeof value !== 'string') throw errors.invalidInput(`Missing ${field}`);
  return value;
}

function secretKey(value: unknown) {
  if (!isSecretKey(value)) throw errors.invalidInput('Unknown secret key');
  return value;
}

/** Every renderer→main call goes through one validated channel. */
async function dispatch(command: string, rawArgs: unknown): Promise<unknown> {
  const args = asRecord(rawArgs);

  switch (command) {
    case 'db:invoke':
      return invokeRepository(getRepository(), args.command);

    case 'secret:get': {
      const key = secretKey(args.key);
      // Subtitle credentials are only used by main-process proxies; the
      // renderer never needs their values.
      if (key.startsWith('OpenSubtitles') || key === 'WyzieApiKey') return null;
      return readSecret(key);
    }

    case 'secret:exists':
      return secretExists(secretKey(args.key));

    case 'secret:set':
      writeSecret(secretKey(args.key), asString(args.value, 'value'));
      return null;

    case 'secret:delete':
      deleteSecret(secretKey(args.key));
      return null;

    case 'secret:keys':
      return SECRET_KEYS;

    case 'tmdb:get':
      return tmdbGet(args.path, args.params);

    case 'tmdb:status':
      return tmdbStatus();

    case 'tmdb:check':
      return tmdbCheck(args.credential);

    case 'imdb:status':
      return imdbStatus();

    case 'imdb:ratings':
      return imdbRatings(args.items);

    case 'imdb:chart':
      return imdbChart(args.mediaType, args.page);

    case 'imdb:search':
      return imdbSearch(args.query, args.includeAdult, args.language);

    case 'imdb:related':
      return imdbRelated(args.imdbId, args.includeAdult, args.language);

    case 'subtitles:status':
      return subtitlesStatus();

    case 'subtitles:search':
      return searchSubtitles(args.request);

    case 'subtitles:download':
      return downloadSubtitle(args.request);

    case 'subtitles:test-key':
      return testWyzieKey(args.key);

    case 'subtitles:test-account':
      return testOpenSubtitlesAccount(args.username, args.password);

    case 'app:open-external': {
      const url = asString(args.url, 'url');
      if (!isSafeExternalUrl(url)) throw errors.unsafeUrl();
      await shell.openExternal(url);
      return null;
    }

    case 'app:data-dir':
      return app.getPath('userData');

    case 'app:set-fullscreen':
      setFullscreen(args.fullscreen === true);
      return null;

    case 'streams:set-referer': {
      const server = args.server;
      if (server !== null && typeof server !== 'string') {
        throw errors.invalidInput('Invalid stream server');
      }
      setNativeStreamReferer(server);
      return null;
    }

    case 'app:adblock-status':
      return adblockStatus();

    case 'update:check':
      return checkForUpdates();

    default:
      throw errors.invalidInput(`Unknown command: ${command}`);
  }
}

/**
 * Auto-update is intentionally inert until a release feed is configured:
 * electron-updater needs a publish target before it can check for releases.
 */
async function checkForUpdates(): Promise<string | null> {
  if (!app.isPackaged) return null;
  try {
    const { autoUpdater } = await import('electron-updater');
    autoUpdater.autoDownload = false;
    const result = await autoUpdater.checkForUpdates();
    return result?.updateInfo.version ?? null;
  } catch (error) {
    log.warn('update check failed', error);
    throw errors.unavailable('Update check failed');
  }
}

export function registerIpcHandlers(): void {
  ipcMain.handle('vela:invoke', async (event, command: unknown, rawArgs: unknown) => {
    // Only the app window may call the bridge.
    const window = getMainWindow();
    if (!window || event.sender !== window.webContents) {
      return { ok: false, error: toPayload(errors.invalidInput('Untrusted sender')) };
    }

    if (typeof command !== 'string') {
      return { ok: false, error: toPayload(errors.invalidInput('Invalid command')) };
    }

    try {
      return { ok: true, value: (await dispatch(command, rawArgs)) ?? null };
    } catch (error) {
      if (!(error instanceof CmdError)) log.error('command failed', command, error);
      return { ok: false, error: toPayload(error) };
    }
  });
}
