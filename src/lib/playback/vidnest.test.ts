import { webcrypto } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  decryptVidnestPayload,
  parseVidnestStream,
  resolveVidnestStream,
  VidnestResolveError,
  VIDNEST_PLAYER_KEY,
  VIDNEST_SERVERS,
} from './vidnest';

beforeAll(() => {
  vi.stubGlobal('crypto', webcrypto);
});

afterAll(() => {
  vi.unstubAllGlobals();
});

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const BETA_RESPONSE = {
  status: 'success',
  url: 'https://ss-cf.money-10.workers.dev/hls/token/master.m3u8',
  type: 'hls',
  quality: 'auto',
  subtitles: [],
};

const LAMDA_RESPONSE = {
  streams: [
    {
      url: 'https://m5f-cf.money-4.workers.dev/hls/token/master.m3u8',
      type: 'hls',
      quality: '720p',
    },
  ],
  totalLanguages: 1,
};

const request = {
  tmdbId: 550,
  mediaType: 'movie' as const,
  titles: ['Fight Club'],
  year: '1999',
  imdbId: 'tt0137523',
};

function base64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

describe('parseVidnestStream', () => {
  it('accepts the Beta single-URL shape', () => {
    const stream = parseVidnestStream(BETA_RESPONSE, 'beta');
    expect(stream?.url).toContain('ss-cf');
    expect(stream?.format).toBe('hls');
  });

  it('accepts the Lamda streams shape', () => {
    const stream = parseVidnestStream(LAMDA_RESPONSE, 'lamda');
    expect(stream?.url).toContain('m5f-cf');
    expect(stream?.format).toBe('hls');
  });

  it('drops non-HTTPS candidates', () => {
    expect(
      parseVidnestStream(
        {
          streams: [
            { url: 'http://insecure.example/master.m3u8' },
            { url: 'https://cdn.example/master.m3u8' },
          ],
        },
        'beta',
      )?.url,
    ).toBe('https://cdn.example/master.m3u8');
  });

  it('accepts the Catflix/Filxer .txt playlist shape as HLS', () => {
    const stream = parseVidnestStream(
      { url: 'https://cdn.example/hls/token/master.txt' },
      'catflix',
    );
    expect(stream?.url).toBe('https://cdn.example/hls/token/master.txt');
    expect(stream?.format).toBe('hls');
  });

  it('accepts the Ophim sources shape as HLS', () => {
    const stream = parseVidnestStream(
      {
        sources: [{ url: 'https://cdn.example/v4/master.txt', type: 'hls', quality: 'auto' }],
      },
      'ophim',
    );
    expect(stream?.url).toBe('https://cdn.example/v4/master.txt');
    expect(stream?.format).toBe('hls');
  });

  it('proxies Prime streams through the VidNest proxy', () => {
    const url = 'https://cdn.example/hls/master.m3u8';
    const stream = parseVidnestStream(
      { streams: [{ url, type: 'hls', headers: { Referer: 'https://moviesapi.to/' } }] },
      'prime',
    );
    expect(stream?.url).toContain('megacloud.animanga.fun/proxy?url=');
    expect(stream?.url).toContain(encodeURIComponent(url));
    expect(stream?.url).toContain(
      encodeURIComponent(JSON.stringify({ Referer: 'https://moviesapi.to/' })),
    );
    expect(stream?.format).toBe('hls');
  });

  it('picks Sigma GS-25 and proxies it', () => {
    const ls = 'https://cdn.example/ls/master.m3u8';
    const gs = 'https://cdn.example/gs/master.m3u8';
    const stream = parseVidnestStream(
      {
        streams: [
          {
            url: ls,
            type: 'hls',
            language: 'LS-25',
            headers: { Referer: 'https://goodstream.cc/' },
          },
          {
            url: gs,
            type: 'hls',
            language: 'GS-25',
            headers: { Referer: 'https://goodstream.cc/' },
          },
        ],
      },
      'sigma',
    );
    expect(stream?.url).toContain(encodeURIComponent(gs));
    expect(stream?.url).not.toContain(encodeURIComponent(ls));
  });

  it('picks the Hindi Delta stream', () => {
    const english = 'https://cdn.example/english/master.m3u8';
    const hindi = 'https://cdn.example/hindi/master.m3u8';
    const stream = parseVidnestStream(
      {
        streams: [
          { url: english, language: 'English' },
          { url: hindi, language: 'Hindi' },
        ],
      },
      'delta',
    );
    expect(stream?.url).toBe(hindi);
    expect(stream?.format).toBe('hls');
  });

  it('routes relative Alfa playlists through vidrift', () => {
    const stream = parseVidnestStream(
      { streams: [{ url: '/hls/token/master.m3u8', language: 'Original' }] },
      'alfa',
    );
    expect(stream?.url).toBe('https://vidrift-cf.money-2.workers.dev/hls/token/master.m3u8');
    expect(stream?.format).toBe('hls');
  });

  it('maps Hexa quality files, preferring the highest quality', () => {
    const stream = parseVidnestStream(
      {
        data: {
          stream: {
            qualities: {
              '360': { url: 'https://cdn.example/360.mp4', type: 'mp4', requiresProxy: true },
              '1080': { url: 'https://cdn.example/1080.mp4', type: 'mp4', requiresProxy: true },
            },
          },
        },
        headers: { Referer: 'https://vidlink.pro/' },
      },
      'hexa',
    );
    expect(stream?.url).toContain('megacloud.animanga.fun/proxy?url=');
    expect(stream?.url).toContain(encodeURIComponent('https://cdn.example/1080.mp4'));
    expect(stream?.format).toBe('file');
  });

  it('maps Gama raw files as file streams', () => {
    const stream = parseVidnestStream(
      {
        streams: [
          {
            url: 'https://cdn.example/movie.mkv',
            type: 'mp4',
            language: 'English',
          },
        ],
      },
      'gama',
    );
    expect(stream?.url).toBe('https://cdn.example/movie.mkv');
    expect(stream?.format).toBe('file');
  });

  it('rejects empty bodies and unknown lanes', () => {
    expect(parseVidnestStream(null, 'beta')).toBeNull();
    expect(parseVidnestStream({}, 'beta')).toBeNull();
    expect(parseVidnestStream({ streams: [] }, 'beta')).toBeNull();
    expect(parseVidnestStream(BETA_RESPONSE, 'nope')).toBeNull();
  });
});

describe('decryptVidnestPayload', () => {
  it('decrypts the v2 envelope with the response nonce', async () => {
    const serverNonce = 'server-nonce';
    const keyBytes = await webcrypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(`${serverNonce}|${VIDNEST_PLAYER_KEY}`),
    );
    const key = await webcrypto.subtle.importKey('raw', keyBytes, 'AES-GCM', false, ['encrypt']);
    const iv = webcrypto.getRandomValues(new Uint8Array(12));
    const ciphertext = await webcrypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      new TextEncoder().encode(JSON.stringify(BETA_RESPONSE)),
    );
    const bytes = new Uint8Array(iv.length + ciphertext.byteLength);
    bytes.set(iv);
    bytes.set(new Uint8Array(ciphertext), iv.length);

    const decrypted = await decryptVidnestPayload({
      v: 2,
      n: serverNonce,
      d: base64Url(bytes),
    });
    expect(decrypted).toEqual(BETA_RESPONSE);
  });

  it('passes through unencrypted bodies', async () => {
    expect(await decryptVidnestPayload(BETA_RESPONSE)).toEqual(BETA_RESPONSE);
  });
});

describe('resolveVidnestStream', () => {
  it('requests Beta first with a nonce', async () => {
    const fetchMock = vi.fn(async () => json(BETA_RESPONSE)) as unknown as typeof fetch;

    const stream = await resolveVidnestStream(request, fetchMock);
    expect(stream.lane).toBe('beta');

    const calls = (fetchMock as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls;
    expect(calls[0]?.[0]).toMatch(
      /^https:\/\/promox\.vidnest\.fun\/flixhq\/movie\/550\?_n=[A-Za-z0-9_-]+$/,
    );
  });

  it('builds the TV episode route', async () => {
    const fetchMock = vi.fn(async () => json(BETA_RESPONSE)) as unknown as typeof fetch;

    await resolveVidnestStream(
      { ...request, tmdbId: 1399, mediaType: 'tv', season: 1, episode: 2 },
      fetchMock,
    );

    const calls = (fetchMock as unknown as { mock: { calls: [string][] } }).mock.calls;
    expect(calls[0]?.[0]).toMatch(/^https:\/\/promox\.vidnest\.fun\/flixhq\/tv\/1399\/1\/2\?_n=/);
  });

  it('falls back to Lamda when Beta has no stream', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      return url.includes('/ophim/') ? json(LAMDA_RESPONSE) : json({}, 502);
    }) as unknown as typeof fetch;

    const stream = await resolveVidnestStream(request, fetchMock);
    expect(stream.lane).toBe('lamda');
  });

  it('falls back to a lane outside the verified pair', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      return url.includes('/yflix/')
        ? json({ url: 'https://cdn.example/catflix/master.m3u8' })
        : json({}, 502);
    }) as unknown as typeof fetch;

    const stream = await resolveVidnestStream(request, fetchMock);
    expect(stream.lane).toBe('catflix');
  });

  it('restricts resolution to the chosen lane', async () => {
    const fetchMock = vi.fn(async () => json(LAMDA_RESPONSE)) as unknown as typeof fetch;

    await resolveVidnestStream({ ...request, lane: 'lamda' }, fetchMock);

    const calls = (fetchMock as unknown as { mock: { calls: [string][] } }).mock.calls;
    expect(calls).toHaveLength(1);
    expect(calls[0]?.[0]).toContain('/ophim/movie/550');
  });

  it('builds a newly mapped movie route when forced', async () => {
    const fetchMock = vi.fn(async () =>
      json({ url: 'https://cdn.example/hls/master.txt' }),
    ) as unknown as typeof fetch;

    await resolveVidnestStream({ ...request, lane: 'catflix' }, fetchMock);

    const calls = (fetchMock as unknown as { mock: { calls: [string][] } }).mock.calls;
    expect(calls[0]?.[0]).toMatch(
      /^https:\/\/promox\.vidnest\.fun\/yflix\/movie\/550\?_n=[A-Za-z0-9_-]+$/,
    );
  });

  it('builds a newly mapped TV route when forced', async () => {
    const fetchMock = vi.fn(async () =>
      json({ streams: [{ url: 'https://cdn.example/gs/master.m3u8', language: 'GS-25' }] }),
    ) as unknown as typeof fetch;

    await resolveVidnestStream(
      { ...request, tmdbId: 1399, mediaType: 'tv', season: 1, episode: 2, lane: 'sigma' },
      fetchMock,
    );

    const calls = (fetchMock as unknown as { mock: { calls: [string][] } }).mock.calls;
    expect(calls[0]?.[0]).toMatch(
      /^https:\/\/promox\.vidnest\.fun\/hollymoviehd\/tv\/1399\/1\/2\?_n=/,
    );
  });

  it('rejects unknown lanes before making a request', async () => {
    const fetchMock = vi.fn() as unknown as typeof fetch;

    await expect(
      resolveVidnestStream({ ...request, lane: 'nope' }, fetchMock),
    ).rejects.toBeInstanceOf(VidnestResolveError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('exposes every sub-server from the provider menu', () => {
    expect(VIDNEST_SERVERS.map((server) => server.id)).toEqual([
      'beta',
      'lamda',
      'prime',
      'sigma',
      'delta',
      'alfa',
      'catflix',
      'filxer',
      'ophim',
      'hexa',
      'zeta',
      'gama',
    ]);
  });

  it('rejects invalid ids and episode metadata', async () => {
    const fetchMock = vi.fn() as unknown as typeof fetch;

    await expect(resolveVidnestStream({ ...request, tmdbId: 0 }, fetchMock)).rejects.toBeInstanceOf(
      VidnestResolveError,
    );
    await expect(
      resolveVidnestStream(
        { ...request, mediaType: 'tv', season: undefined, episode: undefined },
        fetchMock,
      ),
    ).rejects.toBeInstanceOf(VidnestResolveError);
  });

  it('throws a typed error when every lane fails', async () => {
    const fetchMock = vi.fn(async () => json({}, 502)) as unknown as typeof fetch;

    await expect(resolveVidnestStream(request, fetchMock)).rejects.toBeInstanceOf(
      VidnestResolveError,
    );
  });
});
