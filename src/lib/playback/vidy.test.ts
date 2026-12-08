import { describe, expect, it, vi } from 'vitest';
import { decodeVidyStream, parseVidyStream, resolveVidyStream, VidyResolveError } from './vidy';

const MOVIE_SEED = '59866522.NFxwwro7fUUdRhREUjcqSE';
const MOVIE_PAYLOAD =
  'U6ty4UW1x2ex4yrw2PfXW-1NML5uYALavr-y7vYOGNZKtbY9111EaeNPzmqhrimwnoHkyjYcfyXceKGXpgxMQQGb5gjxoKGIZKhiE_RphuZ98V4p5LRpsHlVCRJXIRbexA_gwuw8kcA96bgwM1VOlwZ3kSPgucw_-OJ-HcKJt1IzUoPzGPx-JDFXxwYgSTQQY_FIK0Ki-dW-un1_kfHNugbOEziisMyLG2nSt7XA9IHrQuZOIDF9LPYe7YR9vUUVehbANoZyQOhAjlLlAeqWW33OpoyIPLjOk3FpWbzJnAfs4tRCrahms-KkWpzqx-YLVkHooj18kV93a_sspoDR6xWWeWtNDJfnhPKaSL7-VAzVG-Yhh4aPVnuMNyN8BaOaoJlch5hH8-w3c-WQ5wNNdiESadeprDZSPsX9UeG72U8CwgyWkMA3OWU2VtMZp7-ampT-a9e-HGVf4ZULkvtWST-xWdZBQ--Wh-jfxkzzIohMhjDZwrAmKZ3QMtqgLnxUvtkbkzuftKqDJI2TJs6sUmg6909OzilM5-LSE_aX8JFSv77JVb-jTxBAxxq6Gcg8OlmfxpHvgKI39b7FLCCY5wz2YkyPGdhitUpNcMb5Lm7krLrb_tSIosqp-CL6WXtRE-iXnluO9S4xLdkrngWmH2ev9jRuXSq3KRvLiVLaBBuZMw_ciUoJ_Q23zbU6GJIwRaH8b96WG6EXVVyZkwLlsJiOh6UyPjtrnHjaeAZi25Xx2tQpxIUSL7SxAXx_VQiCIQT_zn6oR6SKnHjWWcKTqtk65sGqFaIHL9Xm1-rO2B3bimV2xpb7_bXFJaeGLG6j5iaQFERPCltKk4OVe-eBO1sR4puJHtjKBCjIrSrR5dhlX0WD5wDzrdLBBb_FVThQXbRtblXnt7XVYytFOGA5nmfwRXLc-Y67B9tHMopTme3ld1SpbpqvNp7gsh2B5aIK5rjp33vRzhQ0pUu_pg6rdYlt2eEjcJWaBoSPe4ghibddbmvOVH_38yRVzaX5GO3zDb6eQ30PBWnj3PdGUY9Fgo6Qvz0Memfwk25u9aVM-YzomuQIMtJCG-aS9KXyRsnobsBf-qNeygWWIObJV3o9RKITIRZPmX_V20XQu2h1guTDxma5La98aVnY0uOtQUHdHm5F7CqcRTzmTwzWCYbZ5LjbhAYFv0PmcklSpOqVJAlNOANgc2QF_oFLBKEgcqw25kfTSYsat4ylsHJ5-xyZdsdXnmZciIt9EgaMOreGpXqI0EJB3_E9e_8cU9ojK_GblNUhXQcto_U6HJVhUa7fn7hEEeTBhro5lZxLRTV-6YNEi9EuWMnJ7hjU9UDm0R5CVFnNJiuxPdkWwiX24JW3bFRi90uZjlfRT1FnEqmArDA6Rw8Xo_HhYQ-i';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function text(body: string, status = 200): Response {
  return new Response(body, { status });
}

describe('decodeVidyStream', () => {
  it('picks the master playlist', () => {
    const stream = decodeVidyStream(MOVIE_PAYLOAD, 550, MOVIE_SEED);
    expect(stream).not.toBeNull();
    expect(stream?.url).toContain('/master.m3u8');
    expect(stream?.sources.map((source) => source.quality)).toEqual([
      '1080p',
      '720p',
      '480p',
      '2160p',
    ]);
  });

  it('falls back to the highest-quality variant when there is no master playlist', () => {
    const stream = parseVidyStream({
      sources: [
        { quality: '480p', url: 'https://cdn.example/480.m3u8' },
        { quality: '1080p', url: 'https://cdn.example/1080.m3u8' },
        { quality: '720p', url: 'https://cdn.example/720.m3u8' },
      ],
    });
    expect(stream?.url).toBe('https://cdn.example/1080.m3u8');
  });

  it('treats a 4K label as the highest-quality variant', () => {
    const stream = parseVidyStream({
      sources: [
        { quality: '1080p', url: 'https://cdn.example/1080.m3u8' },
        { quality: '4K', url: 'https://cdn.example/2160.m3u8' },
      ],
    });
    expect(stream?.url).toBe('https://cdn.example/2160.m3u8');
  });

  it('drops non-HTTPS URLs', () => {
    const stream = parseVidyStream({
      sources: [{ quality: 'auto', url: 'http://insecure.example/stream.m3u8' }],
      playlist: 'javascript:alert(1)',
    });
    expect(stream).toBeNull();
  });

  it('rejects malformed payloads', () => {
    expect(parseVidyStream(null)).toBeNull();
    expect(parseVidyStream({})).toBeNull();
    expect(decodeVidyStream('', 550, MOVIE_SEED)).toBeNull();
    expect(decodeVidyStream('not-base64!', 550, MOVIE_SEED)).toBeNull();
  });
});

describe('resolveVidyStream', () => {
  const request = {
    tmdbId: 550,
    mediaType: 'movie' as const,
    titles: ['Fight Club'],
    year: '1999',
    imdbId: 'tt0137523',
  };

  it('requests the seed and tries the next lane when one fails', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/seed?')) return json({ seed: MOVIE_SEED, ttlMs: 30_000 });
      if (url.includes('/miami/sources')) return text('', 502);
      if (url.includes('/boise/sources')) return text(MOVIE_PAYLOAD);
      return text('', 404);
    }) as unknown as typeof fetch;

    const stream = await resolveVidyStream(request, fetchMock);
    expect(stream.sources).toHaveLength(4);

    const urls = (fetchMock as unknown as { mock: { calls: [string][] } }).mock.calls.map(
      (call) => call[0],
    );
    expect(urls[0]).toContain('/seed?mediaId=550');
    expect(urls.some((url) => url.includes('/miami/sources'))).toBe(true);
    expect(urls.some((url) => url.includes('/boise/sources'))).toBe(true);
    expect(urls.some((url) => url.includes('title=Fight%2520Club'))).toBe(true);
    expect(urls.some((url) => url.includes('enc=2'))).toBe(true);
    expect(urls.some((url) => url.includes(`seed=${MOVIE_SEED}`))).toBe(true);
  });

  it('tries the original title when the localised title finds nothing', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/seed?')) return json({ seed: MOVIE_SEED, ttlMs: 30_000 });
      if (url.includes('title=Le%2520Club')) return text('', 500);
      if (url.includes('title=Fight%2520Club')) return text(MOVIE_PAYLOAD);
      return text('', 500);
    }) as unknown as typeof fetch;

    const stream = await resolveVidyStream(
      { ...request, titles: ['Le Club', 'Fight Club'] },
      fetchMock,
    );
    expect(stream.url).toContain('/master.m3u8');
  });

  it('skips a lane whose playlist runtime belongs to another title', async () => {
    let playlists = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/seed?')) return json({ seed: MOVIE_SEED, ttlMs: 30_000 });
      if (url.includes('/sources')) return text(MOVIE_PAYLOAD);
      if (url.includes('master.m3u8')) {
        playlists += 1;
        return text('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\n1080.m3u8\n');
      }
      if (url.endsWith('1080.m3u8')) {
        return text(
          playlists === 1
            ? '#EXTM3U\n#EXTINF:5907.0,\nsegment.ts\n#EXT-X-ENDLIST\n'
            : '#EXTM3U\n#EXTINF:9283.0,\nsegment.ts\n#EXT-X-ENDLIST\n',
        );
      }
      return text('', 404);
    }) as unknown as typeof fetch;

    const stream = await resolveVidyStream({ ...request, runtimeMinutes: 156 }, fetchMock);
    expect(stream.url).toContain('/master.m3u8');
    expect(playlists).toBe(2);

    const sourceCalls = (fetchMock as unknown as { mock: { calls: [string][] } }).mock.calls
      .map((call) => call[0])
      .filter((url) => url.includes('/sources'));
    expect(sourceCalls).toHaveLength(2);
  });

  it('accepts the first matching lane without trying the rest', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/seed?')) return json({ seed: MOVIE_SEED, ttlMs: 30_000 });
      if (url.includes('/sources')) return text(MOVIE_PAYLOAD);
      if (url.includes('master.m3u8')) {
        return text('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\n1080.m3u8\n');
      }
      if (url.endsWith('1080.m3u8')) {
        return text('#EXTM3U\n#EXTINF:9283.0,\nsegment.ts\n#EXT-X-ENDLIST\n');
      }
      return text('', 404);
    }) as unknown as typeof fetch;

    await resolveVidyStream({ ...request, runtimeMinutes: 156 }, fetchMock);

    const sourceCalls = (fetchMock as unknown as { mock: { calls: [string][] } }).mock.calls
      .map((call) => call[0])
      .filter((url) => url.includes('/sources'));
    expect(sourceCalls).toHaveLength(1);
  });

  it('restricts resolution to the chosen server', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/seed?')) return json({ seed: MOVIE_SEED, ttlMs: 30_000 });
      if (url.includes('/nashville/sources')) return text(MOVIE_PAYLOAD);
      return text('', 404);
    }) as unknown as typeof fetch;

    const stream = await resolveVidyStream({ ...request, lane: 'nashville' }, fetchMock);
    expect(stream.lane).toBe('nashville');

    const sourceCalls = (fetchMock as unknown as { mock: { calls: [string][] } }).mock.calls
      .map((call) => call[0])
      .filter((url) => url.includes('/sources'));
    expect(sourceCalls).toHaveLength(1);
    expect(sourceCalls[0]).toContain('/nashville/sources');
  });

  it('does not wait for a playlist probe when a server is chosen', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/seed?')) return json({ seed: MOVIE_SEED, ttlMs: 30_000 });
      if (url.includes('/miami/sources')) return text(MOVIE_PAYLOAD);
      return text('', 404);
    }) as unknown as typeof fetch;

    const stream = await resolveVidyStream(
      { ...request, lane: 'miami', runtimeMinutes: 156 },
      fetchMock,
    );
    expect(stream.lane).toBe('miami');

    const calls = (fetchMock as unknown as { mock: { calls: [string][] } }).mock.calls.map(
      (call) => call[0],
    );
    expect(calls.some((url) => url.includes('master.m3u8'))).toBe(false);
  });

  it('walks the whole original-audio server list before failing', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/seed?')) return json({ seed: MOVIE_SEED, ttlMs: 30_000 });
      if (url.includes('/nashville/sources')) return text(MOVIE_PAYLOAD);
      return text('', 500);
    }) as unknown as typeof fetch;

    const stream = await resolveVidyStream(request, fetchMock);
    expect(stream.lane).toBe('nashville');

    const sourceCalls = (fetchMock as unknown as { mock: { calls: [string][] } }).mock.calls
      .map((call) => call[0])
      .filter((url) => url.includes('/sources'));
    expect(sourceCalls[0]).toContain('/miami/sources');
    expect(sourceCalls.filter((url) => url.includes('/miami/sources'))).toHaveLength(2);
    expect(sourceCalls.filter((url) => url.includes('/nashville/sources'))).toHaveLength(1);
  });

  it('retries a lane after a temporary server error', async () => {
    let miamiCalls = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/seed?')) return json({ seed: MOVIE_SEED, ttlMs: 30_000 });
      if (url.includes('/miami/sources')) {
        miamiCalls += 1;
        return miamiCalls === 1 ? text('', 502) : text(MOVIE_PAYLOAD);
      }
      return text('', 404);
    }) as unknown as typeof fetch;

    const stream = await resolveVidyStream(request, fetchMock);
    expect(stream.lane).toBe('miami');
    expect(miamiCalls).toBe(2);
  });

  it('refreshes a rejected seed and retries the lane', async () => {
    let seedCalls = 0;
    let sourceCalls = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/seed?')) {
        seedCalls += 1;
        return json({ seed: MOVIE_SEED, ttlMs: 30_000 });
      }
      if (url.includes('/miami/sources')) {
        sourceCalls += 1;
        return sourceCalls === 1 ? text('', 401) : text(MOVIE_PAYLOAD);
      }
      return text('', 404);
    }) as unknown as typeof fetch;

    const stream = await resolveVidyStream({ ...request, lane: 'miami' }, fetchMock);
    expect(stream.lane).toBe('miami');
    expect(seedCalls).toBe(2);
    expect(sourceCalls).toBe(2);
  });

  it('rejects an unknown server before making a request', async () => {
    const fetchMock = vi.fn() as unknown as typeof fetch;
    await expect(
      resolveVidyStream({ ...request, lane: 'atlantis' }, fetchMock),
    ).rejects.toBeInstanceOf(VidyResolveError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('keeps the first source when no lane matches the expected runtime', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/seed?')) return json({ seed: MOVIE_SEED, ttlMs: 30_000 });
      if (url.includes('/sources')) return text(MOVIE_PAYLOAD);
      if (url.includes('master.m3u8')) {
        return text('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\n1080.m3u8\n');
      }
      if (url.endsWith('1080.m3u8')) {
        return text('#EXTM3U\n#EXTINF:5907.0,\nsegment.ts\n#EXT-X-ENDLIST\n');
      }
      return text('', 404);
    }) as unknown as typeof fetch;

    const stream = await resolveVidyStream({ ...request, runtimeMinutes: 300 }, fetchMock);
    expect(stream.url).toContain('/master.m3u8');
  });

  it('throws a typed error when every lane fails', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/seed?')) return json({ seed: MOVIE_SEED, ttlMs: 30_000 });
      return text('', 404);
    }) as unknown as typeof fetch;

    await expect(resolveVidyStream(request, fetchMock)).rejects.toBeInstanceOf(VidyResolveError);
  });

  it('rejects invalid ids and empty title lists', async () => {
    const fetchMock = vi.fn() as unknown as typeof fetch;
    await expect(resolveVidyStream({ ...request, tmdbId: 0 }, fetchMock)).rejects.toBeInstanceOf(
      VidyResolveError,
    );
    await expect(
      resolveVidyStream({ ...request, titles: ['', '  '] }, fetchMock),
    ).rejects.toBeInstanceOf(VidyResolveError);
  });
});
