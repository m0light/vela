import { afterEach, describe, expect, it } from 'vitest';
import type { NativeHttpRequest, NativeHttpResponse, VelaNativeBridge } from './bridge';
import { createNativeFetch, setNativeStreamReferer } from './http';

interface FakeBridge extends VelaNativeBridge {
  requests: NativeHttpRequest[];
  cancelled: string[];
  respond(request: NativeHttpRequest): NativeHttpResponse;
}

function createFakeBridge(
  respond: (request: NativeHttpRequest) => NativeHttpResponse = (request) => ({
    status: 200,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ok: true, url: request.url }),
    bodyEncoding: 'utf8',
    finalUrl: request.url,
  }),
): FakeBridge {
  const requests: NativeHttpRequest[] = [];
  const cancelled: string[] = [];
  return {
    requests,
    cancelled,
    respond,
    async httpRequest(request) {
      requests.push(request);
      return respond(request);
    },
    async httpCancel({ id }) {
      cancelled.push(id);
    },
  } as FakeBridge;
}

afterEach(() => {
  setNativeStreamReferer(null);
});

describe('native fetch shim', () => {
  it('builds a real Response from the bridge envelope', async () => {
    const bridge = createFakeBridge();
    const run = createNativeFetch(bridge);

    const response = await run('https://api.themoviedb.org/3/movie/550');
    expect(response.ok).toBe(true);
    expect(response.status).toBe(200);
    expect(response.url).toBe('https://api.themoviedb.org/3/movie/550');
    expect(response.headers.get('content-type')).toBe('application/json');
    await expect(response.json()).resolves.toMatchObject({ ok: true });
    expect(bridge.requests[0]?.method).toBe('GET');
  });

  it('applies the active provider referer and overrides the caller copy', async () => {
    const bridge = createFakeBridge();
    const run = createNativeFetch(bridge);
    setNativeStreamReferer('vidsrc.pm');

    await run('https://vidprime.top/embed/abc', {
      headers: { referer: 'https://evil.example/', origin: 'https://evil.example' },
    });

    const sent = bridge.requests[0]?.headers ?? {};
    expect(sent.referer).toBe('https://vidprime.top/');
    expect(sent.origin).toBe('https://vidprime.top');
    expect(Object.keys(sent).filter((key) => key.toLowerCase() === 'referer')).toHaveLength(1);
  });

  it('leaves app traffic and bare requests alone', async () => {
    const bridge = createFakeBridge();
    const run = createNativeFetch(bridge);

    setNativeStreamReferer('vidy.st');
    await run('https://image.tmdb.org/t/p/w500/a.jpg');
    expect(bridge.requests[0]?.headers.referer).toBeUndefined();

    setNativeStreamReferer(null);
    await run('https://vidy.st/playlist.m3u8');
    expect(bridge.requests[1]?.headers.referer).toBeUndefined();
  });

  it('keeps subtitle services on their own origin during playback', async () => {
    const bridge = createFakeBridge();
    const run = createNativeFetch(bridge);
    setNativeStreamReferer('vidy.st');

    await run('https://api.opensubtitles.com/api/v1/subtitles');
    await run('https://sub.wyzie.io/search?id=tt0137523');
    expect(bridge.requests[0]?.headers.referer).toBeUndefined();
    expect(bridge.requests[0]?.headers.origin).toBeUndefined();
    expect(bridge.requests[1]?.headers.referer).toBeUndefined();
  });

  it('asks the bridge to stop at redirects for manual validation', async () => {
    const bridge = createFakeBridge();
    const run = createNativeFetch(bridge);

    await run('https://www.opensubtitles.org/download/file', { redirect: 'manual' });
    await run('https://api.opensubtitles.com/api/v1/subtitles');
    expect(bridge.requests[0]?.followRedirects).toBe(false);
    expect(bridge.requests[1]?.followRedirects).toBe(true);
  });

  it('maps an aborted signal to http.cancel', async () => {
    const bridge = createFakeBridge();
    bridge.httpRequest = async (request) => {
      bridge.requests.push(request);
      return new Promise<NativeHttpResponse>(() => undefined);
    };
    const run = createNativeFetch(bridge);
    const controller = new AbortController();
    const pending = run('https://vidnest.fun/api', { signal: controller.signal });

    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(bridge.cancelled).toHaveLength(1);
  });

  it('decodes base64 binary bodies and copies the byte range', async () => {
    const bytes = new Uint8Array([0, 1, 2, 250, 255]);
    const bridge = createFakeBridge((request) => ({
      status: 206,
      headers: { 'content-type': 'video/mp2t' },
      body: btoa(String.fromCharCode(...bytes)),
      bodyEncoding: 'base64',
      finalUrl: request.url,
    }));
    const run = createNativeFetch(bridge);

    const response = await run('https://media.example/segment.ts', {
      headers: { range: 'bytes=0-4' },
    });
    expect(await response.arrayBuffer()).toEqual(bytes.buffer);
    expect(bridge.requests[0]?.headers.range).toBe('bytes=0-4');
  });

  it('keeps AniList on its own origin and sends the JSON POST body', async () => {
    const bridge = createFakeBridge();
    const run = createNativeFetch(bridge);
    setNativeStreamReferer('vidy.st');

    await run('https://graphql.anilist.co', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"query":"{ x }"}',
    });

    const sent = bridge.requests[0];
    expect(sent?.method).toBe('POST');
    expect(sent?.body).toBe('{"query":"{ x }"}');
    expect(sent?.headers.referer).toBeUndefined();
    expect(sent?.headers.origin).toBeUndefined();
  });

  it('rejects immediately when the signal is already aborted', async () => {
    const bridge = createFakeBridge();
    const run = createNativeFetch(bridge);
    const controller = new AbortController();
    controller.abort();

    await expect(run('https://vidy.st/x', { signal: controller.signal })).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(bridge.requests).toHaveLength(0);
  });
});
