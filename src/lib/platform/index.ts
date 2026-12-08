import type { Platform } from './types';
import { isElectron, isNative } from './detect';

export type {
  Platform,
  PlatformKind,
  SecretsAdapter,
  SecretKey,
  MetadataAdapter,
  SubtitlesAdapter,
  TmdbCredentialSource,
} from './types';

export { isElectron, isNative } from './detect';

/**
 * Adapters are imported dynamically so neither the browser preview nor the
 * desktop renderer evaluates the other shell's bridge.
 */
export async function createPlatform(): Promise<Platform> {
  if (isElectron()) {
    const { createElectronPlatform } = await import('./electron');
    return createElectronPlatform();
  }
  if (isNative()) {
    const { createNativePlatform } = await import('./native');
    return createNativePlatform();
  }
  const { createWebPlatform } = await import('./web');
  return createWebPlatform();
}
