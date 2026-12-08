import { describe, expect, it, vi } from 'vitest';
import type {
  NativePlayerEvent,
  NativePlayerOpenRequest,
} from '@/lib/playback/native-player-types';
import type { VelaNativeBridge } from './bridge';
import { createNativePlayer } from './player';

interface BridgeHarness {
  bridge: VelaNativeBridge;
  commands: string[];
  opened: NativePlayerOpenRequest[];
  seeks: number[];
  volumes: { volume: number; muted: boolean }[];
  rates: number[];
  qualities: { height: number | null }[];
  displayModes: { mode: string }[];
  audio: { trackId: string | null }[];
  subtitles: { trackId: string | null }[];
  removed: boolean;
  emit(event: NativePlayerEvent): void;
}

function createBridgeHarness(): BridgeHarness {
  const commands: string[] = [];
  const opened: NativePlayerOpenRequest[] = [];
  const seeks: number[] = [];
  const volumes: { volume: number; muted: boolean }[] = [];
  const rates: number[] = [];
  const qualities: { height: number | null }[] = [];
  const displayModes: { mode: string }[] = [];
  const audio: { trackId: string | null }[] = [];
  const subtitles: { trackId: string | null }[] = [];
  let listener: ((event: NativePlayerEvent) => void) | null = null;
  let removed = false;

  const bridge = {
    async playerOpen(request: NativePlayerOpenRequest) {
      commands.push('open');
      opened.push(request);
    },
    async playerClose() {
      commands.push('close');
    },
    async playerPlay() {
      commands.push('play');
    },
    async playerPause() {
      commands.push('pause');
    },
    async playerSeek({ seconds }: { seconds: number }) {
      commands.push('seek');
      seeks.push(seconds);
    },
    async playerSetVolume({ volume, muted }: { volume: number; muted: boolean }) {
      commands.push('volume');
      volumes.push({ volume, muted });
    },
    async playerSetRate({ rate }: { rate: number }) {
      commands.push('rate');
      rates.push(rate);
    },
    async playerSetQuality({ height }: { height: number | null }) {
      commands.push('quality');
      qualities.push({ height });
    },
    async playerSetDisplayMode({ mode }: { mode: string }) {
      commands.push('display');
      displayModes.push({ mode });
    },
    async playerSetAudio({ trackId }: { trackId: string | null }) {
      commands.push('audio');
      audio.push({ trackId });
    },
    async playerSetSubtitle({ trackId }: { trackId: string | null }) {
      commands.push('subtitle');
      subtitles.push({ trackId });
    },
    async addListener(event: string, callback: (event: NativePlayerEvent) => void) {
      expect(event).toBe('playerEvent');
      listener = callback;
      return {
        async remove() {
          removed = true;
        },
      };
    },
  } as unknown as VelaNativeBridge;

  return {
    bridge,
    commands,
    opened,
    seeks,
    volumes,
    rates,
    qualities,
    displayModes,
    audio,
    subtitles,
    get removed() {
      return removed;
    },
    emit(event) {
      listener?.(event);
    },
  };
}

const request: NativePlayerOpenRequest = {
  stream: 'https://example.test/master.m3u8',
  format: 'hls',
  startAtSeconds: 12,
  autoplay: true,
  server: 'vidy',
  headers: { Referer: 'https://vidy.example/' },
};

describe('native player adapter', () => {
  it('forwards open and transport commands in order', async () => {
    const harness = createBridgeHarness();
    const player = createNativePlayer(harness.bridge);

    await player.open(request);
    await player.seek(42);
    await player.setVolume(0.5, true);
    await player.setRate(1.25);
    await player.setQuality('auto');
    await player.setQuality(720);
    await player.setDisplayMode('fill');
    await player.setDisplayMode('zoom');
    await player.setAudio('audio:1:0');
    await player.setSubtitle('text:2:0');
    await player.setSubtitle(null);
    await player.play();
    await player.pause();
    await player.close();

    expect(harness.opened).toEqual([request]);
    expect(harness.commands).toEqual([
      'open',
      'seek',
      'volume',
      'rate',
      'quality',
      'quality',
      'display',
      'display',
      'audio',
      'subtitle',
      'subtitle',
      'play',
      'pause',
      'close',
    ]);
    expect(harness.seeks).toEqual([42]);
    expect(harness.volumes).toEqual([{ volume: 0.5, muted: true }]);
    expect(harness.rates).toEqual([1.25]);
    expect(harness.qualities).toEqual([{ height: null }, { height: 720 }]);
    expect(harness.displayModes).toEqual([{ mode: 'fill' }, { mode: 'zoom' }]);
    expect(harness.audio).toEqual([{ trackId: 'audio:1:0' }]);
    expect(harness.subtitles).toEqual([{ trackId: 'text:2:0' }, { trackId: null }]);
  });

  it('delivers engine events and unsubscribes through the Capacitor handle', async () => {
    const harness = createBridgeHarness();
    const player = createNativePlayer(harness.bridge);
    const listener = vi.fn();

    const off = await player.onEvent(listener);
    const event: NativePlayerEvent = {
      type: 'position',
      positionSeconds: 30,
      durationSeconds: 120,
      playing: true,
      playWhenReady: true,
      bufferedEndSeconds: 45,
      videoHeight: 1080,
    };
    harness.emit(event);

    expect(listener).toHaveBeenCalledWith(event);
    expect(harness.removed).toBe(false);

    off();
    expect(harness.removed).toBe(true);
  });
});
