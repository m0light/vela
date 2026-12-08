import { describe, expect, it, vi } from 'vitest';
import {
  buildVsembedPlaylistUrl,
  decryptVsembedStreamUrls,
  parseVsembedEmbedSrc,
  parseVsembedPlayerConfig,
  parseVsembedPlayerUrl,
  parseVsembedStreams,
  resolveVsembedStream,
  VsembedResolveError,
  VSEMBED_SERVERS,
} from './vsembed';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function html(body: string): Response {
  return new Response(body, { status: 200, headers: { 'content-type': 'text/html' } });
}

const MOVIE_STREAM = 'https://stream.example/pl/' + 'a'.repeat(64);

const MOVIE_LANDING = `<script>
window.CFG = {"metaApi":"https://data.vidsrc.sh/api.php?type=movie\\u0026tmdb=550","playerUrl":"/embed/player/movie/550?vs=player-token","isTvIndex":false};
</script>`;

const MOVIE_PLAYER = `<script>
window.CONFIG = {"mediaType":"movie","api":"https://data.vidsrc.sh/api.php?type=movie&tmdb=550&stream_urls","metaApi":"https://data.vidsrc.sh/api.php?type=movie&tmdb=550","apiToken":"api-token","season":null,"episode":null};
</script>`;

const TV_PLAYER = `<script>
window.CONFIG = {"mediaType":"tv","streamBase":"https://data.vidsrc.sh/api.php?type=tv&tmdb=1399","metaApi":"https://data.vidsrc.sh/api.php?type=tv&tmdb=1399","apiToken":"tv-token","season":null,"episode":null};
</script>`;

const request = {
  tmdbId: 550,
  mediaType: 'movie' as const,
  titles: ['Fight Club'],
  year: '1999',
  imdbId: 'tt0137523',
};

describe('parseVsembedEmbedSrc', () => {
  it('accepts the signed Stellar landing URL', () => {
    expect(
      parseVsembedEmbedSrc({
        src: 'https://stellarconductornexus.com/embed/movie/550?vs=token',
      }),
    ).toBe('https://stellarconductornexus.com/embed/movie/550?vs=token');
  });

  it('rejects non-HTTPS and foreign hosts', () => {
    expect(parseVsembedEmbedSrc({ src: 'http://stellarconductornexus.com/embed/movie/550' })).toBe(
      null,
    );
    expect(parseVsembedEmbedSrc({ src: 'https://evil.example/embed/movie/550' })).toBeNull();
    expect(parseVsembedEmbedSrc({})).toBeNull();
  });
});

describe('parseVsembedPlayerUrl', () => {
  it('decodes the landing page player config', () => {
    expect(parseVsembedPlayerUrl(MOVIE_LANDING)).toBe(
      'https://stellarconductornexus.com/embed/player/movie/550?vs=player-token',
    );
  });

  it('rejects pages without a Stellar player URL', () => {
    expect(parseVsembedPlayerUrl('<html></html>')).toBeNull();
    expect(
      parseVsembedPlayerUrl(
        '<script>window.CFG = {"playerUrl":"https://evil.example/embed/player"};</script>',
      ),
    ).toBeNull();
  });
});

describe('parseVsembedPlayerConfig', () => {
  it('reads the player token and endpoints', () => {
    expect(parseVsembedPlayerConfig(MOVIE_PLAYER)).toMatchObject({
      apiToken: 'api-token',
      mediaType: 'movie',
      api: expect.stringContaining('stream_urls'),
    });
  });

  it('returns null for an unrelated page', () => {
    expect(parseVsembedPlayerConfig('<html></html>')).toBeNull();
  });
});

describe('parseVsembedStreams', () => {
  it('reads a plain stream array', () => {
    expect(
      parseVsembedStreams({ status_code: '200', data: { stream_urls: [MOVIE_STREAM] } }),
    ).toEqual([MOVIE_STREAM]);
  });

  it('drops insecure, DASH and MKV targets', () => {
    expect(
      parseVsembedStreams({
        status_code: '200',
        data: {
          stream_urls: [
            'http://stream.example/pl/insecure',
            'https://stream.example/pl/manifest.mpd',
            'https://stream.example/pl/movie.mkv',
            MOVIE_STREAM,
          ],
        },
      }),
    ).toEqual([MOVIE_STREAM]);
  });

  it('rejects error responses and encrypted strings', () => {
    expect(parseVsembedStreams({ status_code: '403', data: {} })).toEqual([]);
    expect(
      parseVsembedStreams({ status_code: '200', data: { stream_urls: 'ciphertext' } }),
    ).toEqual([]);
  });
});

describe('buildVsembedPlaylistUrl', () => {
  it('uses the token-stamped iOS route', () => {
    expect(buildVsembedPlaylistUrl(MOVIE_STREAM, 'jwt-token')).toBe(
      `https://stream.example/pli/${'a'.repeat(64)}/master.m3u8?token=jwt-token`,
    );
  });

  it('accepts the legacy master suffix and replaces a stale token', () => {
    expect(buildVsembedPlaylistUrl(`${MOVIE_STREAM}/master.m3u8?token=old`, 'new')).toBe(
      `https://stream.example/pli/${'a'.repeat(64)}/master.m3u8?token=new`,
    );
  });

  it('rejects URLs that are not static playlists', () => {
    expect(buildVsembedPlaylistUrl('https://stream.example/watch/abc', 'token')).toBeNull();
    expect(
      buildVsembedPlaylistUrl('http://stream.example/pl/' + 'a'.repeat(64), 'token'),
    ).toBeNull();
    expect(buildVsembedPlaylistUrl(MOVIE_STREAM, '')).toBeNull();
  });
});

describe('decryptVsembedStreamUrls', () => {
  it('passes plain arrays through', async () => {
    await expect(
      decryptVsembedStreamUrls({ data: { stream_urls: [MOVIE_STREAM] } }),
    ).resolves.toEqual([MOVIE_STREAM]);
  });

  it('runs the inline WebAssembly decryptor', async () => {
    const memory = new WebAssembly.Memory({ initial: 1 });
    const plaintext = 'https://stream.example/pl/decrypted\nhttps://stream.example/pl/second';
    const bytes = new TextEncoder().encode(plaintext);
    const exports = {
      memory,
      alloc: () => 64,
      decrypt: (pointer: number) => {
        new Uint8Array(memory.buffer, pointer + 12, bytes.length).set(bytes);
        return bytes.length;
      },
    };
    const compile = vi
      .spyOn(WebAssembly, 'compile')
      .mockResolvedValueOnce({} as WebAssembly.Module);
    const instantiate = vi
      .spyOn(WebAssembly, 'instantiate')
      .mockResolvedValueOnce({ exports } as unknown as WebAssembly.Instance);

    try {
      await expect(
        decryptVsembedStreamUrls({
          data: { stream_urls: 'bm90LXJlYWwtY2lwaGVydGV4dA==' },
          vs: { wasm: 'AA==' },
        }),
      ).resolves.toEqual([
        'https://stream.example/pl/decrypted',
        'https://stream.example/pl/second',
      ]);
    } finally {
      compile.mockRestore();
      instantiate.mockRestore();
    }
  });

  it('returns an empty list when no decryptor is supplied', async () => {
    await expect(
      decryptVsembedStreamUrls({ data: { stream_urls: 'ciphertext' }, vs: {} }),
    ).resolves.toEqual([]);
  });
});

describe('resolveVsembedStream', () => {
  function movieFetch(overrides: Record<string, Response | (() => Response)> = {}) {
    return vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const override = overrides[url];
      if (override) return typeof override === 'function' ? override() : override;
      if (url === 'https://vsembed.ru/vs_src.php?type=movie&id=550') {
        return json({ src: 'https://stellarconductornexus.com/embed/movie/550?vs=landing-token' });
      }
      if (url === 'https://stellarconductornexus.com/embed/movie/550?vs=landing-token') {
        return html(MOVIE_LANDING);
      }
      if (url === 'https://stellarconductornexus.com/embed/player/movie/550?vs=player-token') {
        return html(MOVIE_PLAYER);
      }
      if (url === 'https://data.vidsrc.sh/api.php?type=movie&tmdb=550') {
        return json({
          status_code: '200',
          data: { title: 'Fight Club', stream_urls_api_host: 'stream.example' },
        });
      }
      if (
        url === 'https://stream.example/api.php?type=movie&tmdb=550&stream_urls&api_token=api-token'
      ) {
        return json({
          status_code: '200',
          data: {
            stream_urls: [MOVIE_STREAM],
            backdrop: 'https://image.tmdb.org/t/p/w1280/backdrop.jpg',
          },
        });
      }
      if (url === 'https://stream.example/generate.php?api_token=api-token') {
        return new Response('jwt-token');
      }
      if (url === `https://stream.example/pli/${'a'.repeat(64)}/master.m3u8?token=jwt-token`) {
        return new Response('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1000\n/pli/variant');
      }
      throw new Error(`unexpected request ${url}`);
    }) as unknown as typeof fetch;
  }

  it('follows the wrapper, player and token chain for a movie', async () => {
    const fetchMock = movieFetch();
    const stream = await resolveVsembedStream(request, fetchMock);

    expect(stream.url).toBe(
      `https://stream.example/pli/${'a'.repeat(64)}/master.m3u8?token=jwt-token`,
    );
    expect(stream.lane).toBe('server-1');
    expect(stream.format).toBe('hls');
    expect(stream.thumbnail).toBe('https://image.tmdb.org/t/p/w1280/backdrop.jpg');
  });

  it('falls back to the second mirror when the first manifest is rejected', async () => {
    const secondStream = 'https://stream.example/pl/' + 'b'.repeat(64);
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === 'https://stream.example/generate.php?api_token=api-token') {
        return new Response('jwt-token');
      }
      if (url === `https://stream.example/pli/${'a'.repeat(64)}/master.m3u8?token=jwt-token`) {
        return html('<html>blocked</html>');
      }
      if (url === `https://stream.example/pli/${'b'.repeat(64)}/master.m3u8?token=jwt-token`) {
        return new Response('#EXTM3U');
      }
      if (
        url === 'https://stream.example/api.php?type=movie&tmdb=550&stream_urls&api_token=api-token'
      ) {
        return json({ status_code: '200', data: { stream_urls: [MOVIE_STREAM, secondStream] } });
      }
      if (url === 'https://data.vidsrc.sh/api.php?type=movie&tmdb=550') {
        return json({ status_code: '200', data: { stream_urls_api_host: 'stream.example' } });
      }
      if (url === 'https://vsembed.ru/vs_src.php?type=movie&id=550') {
        return json({ src: 'https://stellarconductornexus.com/embed/movie/550?vs=landing-token' });
      }
      if (url === 'https://stellarconductornexus.com/embed/movie/550?vs=landing-token') {
        return html(MOVIE_LANDING);
      }
      if (url === 'https://stellarconductornexus.com/embed/player/movie/550?vs=player-token') {
        return html(MOVIE_PLAYER);
      }
      throw new Error(`unexpected request ${url}`);
    }) as unknown as typeof fetch;

    const stream = await resolveVsembedStream(request, fetchMock);
    expect(stream.url).toContain('b'.repeat(64));
    expect(stream.lane).toBe('server-2');
  });

  it('resolves a forced mirror', async () => {
    const secondStream = 'https://stream.example/pl/' + 'b'.repeat(64);
    const fetchMock = movieFetch({
      'https://stream.example/api.php?type=movie&tmdb=550&stream_urls&api_token=api-token': json({
        status_code: '200',
        data: { stream_urls: [MOVIE_STREAM, secondStream] },
      }),
      [`https://stream.example/pli/${'b'.repeat(64)}/master.m3u8?token=jwt-token`]: new Response(
        '#EXTM3U',
      ),
    });

    const stream = await resolveVsembedStream({ ...request, lane: 'server-2' }, fetchMock);
    expect(stream.url).toContain('b'.repeat(64));
    expect(stream.lane).toBe('server-2');
  });

  it('rejects an unknown mirror before making a request', async () => {
    const fetchMock = vi.fn() as unknown as typeof fetch;

    await expect(
      resolveVsembedStream({ ...request, lane: 'server-9' }, fetchMock),
    ).rejects.toBeInstanceOf(VsembedResolveError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('builds the TV stream endpoint for the requested episode', async () => {
    const calls: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url === 'https://vsembed.ru/vs_src.php?type=tv&id=1399&s=1&e=2') {
        return json({ src: 'https://stellarconductornexus.com/embed/tv/1399?vs=landing-token' });
      }
      if (url === 'https://stellarconductornexus.com/embed/tv/1399?vs=landing-token') {
        return html(
          '<script>window.CFG = {"playerUrl":"/embed/player/tv/1399?vs=player-token"};</script>',
        );
      }
      if (url === 'https://stellarconductornexus.com/embed/player/tv/1399?vs=player-token') {
        return html(TV_PLAYER);
      }
      if (url === 'https://data.vidsrc.sh/api.php?type=tv&tmdb=1399') {
        return json({ status_code: '200', data: { stream_urls_api_host: 'stream.example' } });
      }
      if (
        url ===
        'https://stream.example/api.php?type=tv&tmdb=1399&season=1&episode=2&stream_urls&api_token=tv-token'
      ) {
        return json({ status_code: '200', data: { stream_urls: [MOVIE_STREAM] } });
      }
      if (url === 'https://stream.example/generate.php?api_token=tv-token') {
        return new Response('tv-jwt');
      }
      if (url === `https://stream.example/pli/${'a'.repeat(64)}/master.m3u8?token=tv-jwt`) {
        return new Response('#EXTM3U');
      }
      throw new Error(`unexpected request ${url}`);
    }) as unknown as typeof fetch;

    const stream = await resolveVsembedStream(
      { ...request, tmdbId: 1399, mediaType: 'tv', season: 1, episode: 2 },
      fetchMock,
    );
    expect(stream.url).toContain('token=tv-jwt');
    expect(calls).toContain(
      'https://stream.example/api.php?type=tv&tmdb=1399&season=1&episode=2&stream_urls&api_token=tv-token',
    );
  });

  it('rejects invalid ids before making a request', async () => {
    const fetchMock = vi.fn() as unknown as typeof fetch;

    await expect(resolveVsembedStream({ ...request, tmdbId: 0 }, fetchMock)).rejects.toBeInstanceOf(
      VsembedResolveError,
    );
    await expect(
      resolveVsembedStream(
        { ...request, mediaType: 'tv', season: undefined, episode: undefined },
        fetchMock,
      ),
    ).rejects.toBeInstanceOf(VsembedResolveError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('throws when the player has no token', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === 'https://vsembed.ru/vs_src.php?type=movie&id=550') {
        return json({ src: 'https://stellarconductornexus.com/embed/movie/550?vs=landing-token' });
      }
      if (url === 'https://stellarconductornexus.com/embed/movie/550?vs=landing-token') {
        return html(MOVIE_LANDING);
      }
      if (url === 'https://stellarconductornexus.com/embed/player/movie/550?vs=player-token') {
        return html('<script>window.CONFIG = {"mediaType":"movie"};</script>');
      }
      throw new Error(`unexpected request ${url}`);
    }) as unknown as typeof fetch;

    await expect(resolveVsembedStream(request, fetchMock)).rejects.toBeInstanceOf(
      VsembedResolveError,
    );
  });

  it('throws when the API rejects the token', async () => {
    const fetchMock = movieFetch({
      'https://stream.example/api.php?type=movie&tmdb=550&stream_urls&api_token=api-token': json({
        status_code: '403',
        error: 'invalid api token',
      }),
    });

    await expect(resolveVsembedStream(request, fetchMock)).rejects.toBeInstanceOf(
      VsembedResolveError,
    );
  });

  it('exposes the two stream mirrors', () => {
    expect(VSEMBED_SERVERS.map((server) => server.id)).toEqual(['server-1', 'server-2']);
  });
});
