import type { PlayerAdapter } from '../types';
import type { VelaNativeBridge } from './bridge';
import { nativeStreamHeaderRules } from './http';

/**
 * Transport for the native media engine. Playback state and the video surface
 * live in Kotlin; this adapter only forwards commands and the event channel,
 * so the React chrome can be replaced without touching the bridge.
 */
export function createNativePlayer(bridge: VelaNativeBridge): PlayerAdapter {
  return {
    async open(request) {
      // ExoPlayer fetches outside the renderer's fetch shim, so the active
      // provider rule is resolved here, where the declarations live.
      const headers = nativeStreamHeaderRules(request.stream);
      await bridge.playerOpen(
        headers
          ? {
              ...request,
              headers: headers.headers,
              headerRules: headers.rules,
            }
          : request,
      );
    },
    async close() {
      await bridge.playerClose();
    },
    async play() {
      await bridge.playerPlay();
    },
    async pause() {
      await bridge.playerPause();
    },
    async seek(seconds) {
      await bridge.playerSeek({ seconds });
    },
    async setVolume(volume, muted) {
      await bridge.playerSetVolume({ volume, muted });
    },
    async setRate(rate) {
      await bridge.playerSetRate({ rate });
    },
    async setQuality(height) {
      await bridge.playerSetQuality({ height: height === 'auto' ? null : height });
    },
    async setDisplayMode(mode) {
      await bridge.playerSetDisplayMode({ mode });
    },
    async setAudio(trackId) {
      await bridge.playerSetAudio({ trackId });
    },
    async setSubtitle(trackId) {
      await bridge.playerSetSubtitle({ trackId });
    },
    async onEvent(listener) {
      const handle = await bridge.addListener('playerEvent', listener);
      return () => {
        void handle.remove();
      };
    },
  };
}
