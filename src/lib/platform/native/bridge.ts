import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { PlayerDisplayMode } from '@/lib/playback/display-mode';
import type {
  NativePlayerEvent,
  NativePlayerOpenRequest,
} from '@/lib/playback/native-player-types';
import type { OrientationRequest, SecretKey } from '../types';

export type {
  NativePlayerEvent,
  NativePlayerOpenRequest,
  NativePlayerState,
  NativePlayerTrack,
} from '@/lib/playback/native-player-types';

/**
 * The wire contract for the VelaNative Capacitor plugin.
 *
 * The renderer treats this as the only privileged seam on mobile, exactly as
 * it treats `window.vela.invoke` on Electron. One TypeScript interface, one
 * native implementation; tests inject a fake bridge instead of mocking the
 * Capacitor runtime.
 */

export type NativeHttpMethod = 'GET' | 'HEAD' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface NativeHttpRequest {
  /** Unique per request; `http.cancel` uses it. */
  id: string;
  url: string;
  method: NativeHttpMethod;
  headers: Record<string, string>;
  body?: string | undefined;
  timeoutMs?: number | undefined;
  /** False lets the caller validate each redirect hop itself. */
  followRedirects?: boolean | undefined;
}

export interface NativeHttpResponse {
  status: number;
  headers: Record<string, string>;
  /** UTF-8 for text bodies, base64 for binary ones (segments, images). */
  body: string;
  bodyEncoding: 'utf8' | 'base64';
  finalUrl: string;
}

export interface NativeDbResult {
  changes: number;
  lastInsertId: number;
}

export interface NativeDbRow {
  [column: string]: string | number | null;
}

export interface VelaNativeBridge {
  httpRequest(input: NativeHttpRequest): Promise<NativeHttpResponse>;
  httpCancel(input: { id: string }): Promise<void>;

  playerOpen(input: NativePlayerOpenRequest): Promise<void>;
  playerClose(): Promise<void>;
  playerPlay(): Promise<void>;
  playerPause(): Promise<void>;
  playerSeek(input: { seconds: number }): Promise<void>;
  playerSetVolume(input: { volume: number; muted: boolean }): Promise<void>;
  playerSetRate(input: { rate: number }): Promise<void>;
  /** `null` returns video to adaptive selection. */
  playerSetQuality(input: { height: number | null }): Promise<void>;
  playerSetDisplayMode(input: { mode: PlayerDisplayMode }): Promise<void>;
  playerSetAudio(input: { trackId: string | null }): Promise<void>;
  playerSetSubtitle(input: { trackId: string | null }): Promise<void>;
  playerSetPip(input: { enabled: boolean }): Promise<void>;
  /** Capacitor's standard event channel; the plugin emits `playerEvent`. */
  addListener(
    eventName: 'playerEvent',
    listener: (payload: NativePlayerEvent) => void,
  ): Promise<PluginListenerHandle>;

  secretsGet(input: { key: SecretKey }): Promise<{ value: string | null }>;
  secretsSet(input: { key: SecretKey; value: string }): Promise<void>;
  secretsDelete(input: { key: SecretKey }): Promise<void>;

  dbOpen(input: { name: string }): Promise<void>;
  /** One SQL statement; the renderer splits migrations before calling. */
  dbExecute(input: { sql: string; params: (string | number | null)[] }): Promise<NativeDbResult>;
  dbQuery(input: {
    sql: string;
    params: (string | number | null)[];
  }): Promise<{ rows: NativeDbRow[] }>;

  appOpenExternal(input: { url: string }): Promise<void>;
  appDataDir(): Promise<{ path: string }>;
  appSetFullscreen(input: { fullscreen: boolean }): Promise<void>;
  appSetOrientation(input: { orientation: OrientationRequest }): Promise<void>;
  /** Returns the newest published version, or null when this build is current. */
  appCheckUpdate(input: { version: string }): Promise<{ version: string | null }>;
  appInfo(): Promise<{ version: string; platform: string }>;
}

/**
 * Capacitor's proxy resolves each method by name on the native plugin. Keep
 * the interface above and this cast in sync; the plugin is the one place where
 * the type system cannot see the Kotlin signature.
 */
export const VelaNative = registerPlugin<VelaNativeBridge>('VelaNative');
