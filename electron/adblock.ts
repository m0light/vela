import { app, session } from 'electron';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { log } from './log';

/**
 * uBlock Origin is a Manifest V2 extension. Chromium still supports MV2 when
 * the removal features are disabled, which main.ts does before `ready`.
 *
 * The extension is **not** bundled by default: uBO is GPL-3.0, so shipping it
 * inside Vela makes the distribution a combined work. Users can drop an
 * unpacked uBO build into either directory below; a fork that accepts the
 * licence can also ship one in resources/extensions/ublock.
 */

export interface AdblockStatus {
  loaded: boolean;
  path: string | null;
  name?: string;
  version?: string;
}

let status: AdblockStatus = { loaded: false, path: null };

function candidates(): string[] {
  const list = [join(app.getPath('userData'), 'extensions', 'ublock')];
  if (app.isPackaged) list.push(join(process.resourcesPath, 'extensions', 'ublock'));
  list.push(join(app.getAppPath(), 'vendor', 'ublock'));
  return list;
}

export async function loadAdblockExtension(): Promise<AdblockStatus> {
  for (const directory of candidates()) {
    if (!existsSync(join(directory, 'manifest.json'))) continue;
    try {
      const extension = await session.defaultSession.loadExtension(directory, {
        allowFileAccess: true,
      });
      status = {
        loaded: true,
        path: directory,
        name: extension.name,
        version: extension.version,
      };
      log.info('adblock extension loaded', extension.name, extension.version, directory);
      return status;
    } catch (error) {
      log.warn('adblock extension failed to load', directory, error);
      status = { loaded: false, path: directory };
    }
  }

  log.warn(
    'no adblock extension found; drop an unpacked uBlock Origin build into',
    candidates().join(' or '),
  );
  return status;
}

export function adblockStatus(): AdblockStatus {
  return status;
}
