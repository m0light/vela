import { describe, expect, it } from 'vitest';
import { playerHlsConfig } from './hls-config';

const WORKER = '/assets/hls.worker-test.js';

describe('playerHlsConfig', () => {
  it('moves the transmuxer off the main thread on every shell', () => {
    for (const native of [true, false]) {
      const config = playerHlsConfig({ native, workerPath: WORKER });
      expect(config.enableWorker).toBe(true);
      expect(config.workerPath).toBe(WORKER);
    }
  });

  it('caps the ladder to the display and bounds mobile buffers', () => {
    expect(playerHlsConfig({ native: true, workerPath: WORKER })).toMatchObject({
      capLevelToPlayerSize: true,
      capLevelOnFPSDrop: true,
      backBufferLength: 30,
      maxMaxBufferLength: 90,
      maxBufferSize: 40_000_000,
    });
    expect(playerHlsConfig({ native: false, workerPath: WORKER })).toMatchObject({
      capLevelToPlayerSize: true,
      capLevelOnFPSDrop: false,
      backBufferLength: 90,
      maxMaxBufferLength: 600,
      maxBufferSize: 60_000_000,
    });
  });
});
