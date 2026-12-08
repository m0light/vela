import { describe, expect, it } from 'vitest';
import { MeasureError, measureLadder } from './measure';
import type { NativeSource, NativeStream } from './types';

function stream(url: string, sources: NativeSource[] = []): NativeStream {
  return { url, sources, thumbnail: null, lane: null };
}

function stubFetch(routes: Readonly<Record<string, () => Response>>): typeof fetch {
  const run = async (input: RequestInfo | URL): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const route = routes[url];
    return route ? route() : new Response('missing', { status: 404 });
  };
  return run as unknown as typeof fetch;
}

function playlist(body: string): Response {
  return new Response(body, { status: 200 });
}

function segment(totalBytes: number, servedBytes = 1000): Response {
  return new Response(new Uint8Array(servedBytes), {
    status: 206,
    headers: {
      'content-range': `bytes 0-${servedBytes - 1}/${totalBytes}`,
      'content-length': String(servedBytes),
    },
  });
}

const MASTER = `#EXTM3U
#EXT-X-STREAM-INF:BANDWIDTH=16000000,RESOLUTION=3840x2160,FRAME-RATE=24
https://cdn.test/2160.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=5500000,RESOLUTION=1920x1080,FRAME-RATE=24
https://cdn.test/1080.m3u8`;

const MEDIA_2160 = `#EXTM3U
#EXTINF:6.006,
https://cdn.test/2160-1.ts`;

const MEDIA_1080 = `#EXTM3U
#EXTINF:6.006,
https://cdn.test/1080-1.ts`;

describe('measureLadder', () => {
  it('prices each rung from the segment size the server reports', async () => {
    const run = stubFetch({
      'https://cdn.test/master.m3u8': () => playlist(MASTER),
      'https://cdn.test/2160.m3u8': () => playlist(MEDIA_2160),
      'https://cdn.test/1080.m3u8': () => playlist(MEDIA_1080),
      'https://cdn.test/2160-1.ts': () => segment(12_000_000),
      'https://cdn.test/1080-1.ts': () => segment(4_128_036),
    });

    const result = await measureLadder(stream('https://cdn.test/master.m3u8'), {
      fetchImpl: run,
    });

    expect(result.renditions.map((rung) => rung.height)).toEqual([2160, 1080]);
    expect(result.renditions[0]?.bitrate).toBe(Math.round((12_000_000 * 8) / 6.006));
    expect(result.renditions[0]?.width).toBe(3840);
    expect(result.renditions[0]?.fps).toBe(24);
    expect(result.renditions[1]?.bitrate).toBe(Math.round((4_128_036 * 8) / 6.006));
    expect(result.throughput).toBeGreaterThan(0);
  });

  it('measures a single media playlist using its declared label', async () => {
    const run = stubFetch({
      'https://cdn.test/media.m3u8': () =>
        playlist(`#EXTM3U
#EXTINF:6.006,
https://cdn.test/one.ts`),
      'https://cdn.test/one.ts': () => segment(2_100_000),
    });

    const result = await measureLadder(
      stream('https://cdn.test/media.m3u8', [
        { quality: '720p', url: 'https://cdn.test/media.m3u8' },
      ]),
      { fetchImpl: run },
    );

    expect(result.renditions).toHaveLength(1);
    expect(result.renditions[0]?.height).toBe(720);
    expect(result.renditions[0]?.width).toBe(1280);
    expect(result.renditions[0]?.bitrate).toBe(Math.round((2_100_000 * 8) / 6.006));
  });

  it('keeps the rungs that answered when one is dead', async () => {
    const run = stubFetch({
      'https://cdn.test/master.m3u8': () => playlist(MASTER),
      'https://cdn.test/2160.m3u8': () => new Response('gone', { status: 404 }),
      'https://cdn.test/1080.m3u8': () => playlist(MEDIA_1080),
      'https://cdn.test/1080-1.ts': () => segment(4_128_036),
    });

    const result = await measureLadder(stream('https://cdn.test/master.m3u8'), {
      fetchImpl: run,
    });

    expect(result.renditions.map((rung) => rung.height)).toEqual([1080]);
  });

  it('caps how many rungs it samples', async () => {
    const run = stubFetch({
      'https://cdn.test/master.m3u8': () => playlist(MASTER),
      'https://cdn.test/2160.m3u8': () => playlist(MEDIA_2160),
      'https://cdn.test/2160-1.ts': () => segment(12_000_000),
    });

    const result = await measureLadder(stream('https://cdn.test/master.m3u8'), {
      fetchImpl: run,
      maxRungs: 1,
    });

    expect(result.renditions.map((rung) => rung.height)).toEqual([2160]);
  });

  it('samples the requested rung even below the rung cap', async () => {
    const run = stubFetch({
      'https://cdn.test/master.m3u8': () =>
        playlist(`#EXTM3U
#EXT-X-STREAM-INF:BANDWIDTH=16000000,RESOLUTION=3840x2160
https://cdn.test/2160.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=5500000,RESOLUTION=1920x1080
https://cdn.test/1080.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=2800000,RESOLUTION=1280x720
https://cdn.test/720.m3u8`),
      'https://cdn.test/2160.m3u8': () => playlist(MEDIA_2160),
      'https://cdn.test/720.m3u8': () =>
        playlist(`#EXTM3U
#EXTINF:6.006,
https://cdn.test/720-1.ts`),
      'https://cdn.test/2160-1.ts': () => segment(12_000_000),
      'https://cdn.test/720-1.ts': () => segment(2_100_000),
    });

    const result = await measureLadder(stream('https://cdn.test/master.m3u8'), {
      fetchImpl: run,
      maxRungs: 1,
      targetHeight: 720,
    });

    expect(result.renditions.map((rung) => rung.height)).toEqual([2160, 720]);
  });

  it('fails when nothing can be priced', async () => {
    const run = stubFetch({
      'https://cdn.test/master.m3u8': () => playlist(MASTER),
      'https://cdn.test/2160.m3u8': () => new Response('gone', { status: 404 }),
      'https://cdn.test/1080.m3u8': () => new Response('gone', { status: 404 }),
    });

    await expect(
      measureLadder(stream('https://cdn.test/master.m3u8'), { fetchImpl: run }),
    ).rejects.toBeInstanceOf(MeasureError);
  });

  it('refuses a playlist with no height to price', async () => {
    const run = stubFetch({
      'https://cdn.test/media.m3u8': () =>
        playlist(`#EXTM3U
#EXTINF:6.006,
https://cdn.test/one.ts`),
    });

    await expect(
      measureLadder(stream('https://cdn.test/media.m3u8', [{ quality: 'auto', url: 'x' }]), {
        fetchImpl: run,
      }),
    ).rejects.toBeInstanceOf(MeasureError);
  });

  it('does not turn an HTTP failure into a zero-bitrate rung', async () => {
    const run = stubFetch({
      'https://cdn.test/master.m3u8': () => playlist(MASTER),
      'https://cdn.test/2160.m3u8': () => playlist(MEDIA_2160),
      'https://cdn.test/1080.m3u8': () => playlist(MEDIA_1080),
      'https://cdn.test/2160-1.ts': () => new Response('denied', { status: 403 }),
      'https://cdn.test/1080-1.ts': () => segment(4_128_036),
    });

    const result = await measureLadder(stream('https://cdn.test/master.m3u8'), {
      fetchImpl: run,
    });

    expect(result.renditions.map((rung) => rung.height)).toEqual([1080]);
  });
});
