import { describe, expect, it, vi } from 'vitest';
import {
  parseVidsrcStream,
  resolveVidsrcStream,
  VidsrcResolveError,
  VIDSRC_SERVERS,
} from './vidsrc';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const MOVIE_RESPONSE = {
  result: true,
  type: 'movie',
  title: 'Fight Club',
  tmdb_id: '550',
  imdb_id: 'tt0137523',
  year: 1999,
  sources: [
    {
      file_code: '550',
      url: 'https://pr2.flixcdn.cyou/proxy?url=https%3A%2F%2Fcdn.example%2Findex.m3u8&type=/index.m3u8',
      source: 'h5kq',
      tracks: [],
      qualities: [],
    },
  ],
};

const request = {
  tmdbId: 550,
  mediaType: 'movie' as const,
  titles: ['Fight Club'],
  year: '1999',
  imdbId: 'tt0137523',
};

describe('parseVidsrcStream', () => {
  it('picks the first HTTPS source and keeps the provider lane', () => {
    const stream = parseVidsrcStream(MOVIE_RESPONSE, 'h5kq');
    expect(stream?.url).toContain('pr2.flixcdn.cyou');
    expect(stream?.lane).toBe('h5kq');
    expect(stream?.thumbnail).toBeNull();
    expect(stream?.format).toBe('hls');
  });

  it('keeps DASH sources and drops non-HTTPS ones', () => {
    const stream = parseVidsrcStream(
      {
        result: true,
        sources: [
          { url: 'http://insecure.example/index.m3u8' },
          { url: 'https://cdn.example/index.mpd' },
          { url: 'https://cdn.example/index.m3u8' },
        ],
      },
      'p9fx',
    );
    expect(stream?.url).toBe('https://cdn.example/index.mpd');
    expect(stream?.format).toBe('dash');
  });

  it('maps quality variants from the response', () => {
    const stream = parseVidsrcStream(
      {
        result: true,
        sources: [
          {
            url: 'https://cdn.example/master.m3u8',
            qualities: [
              { url: 'https://cdn.example/1080.m3u8', height: 1080 },
              { url: 'https://cdn.example/720.m3u8', height: 720 },
            ],
          },
        ],
      },
      'h5kq',
    );
    expect(stream?.sources).toEqual([
      { quality: '1080p', url: 'https://cdn.example/1080.m3u8' },
      { quality: '720p', url: 'https://cdn.example/720.m3u8' },
    ]);
  });

  it('rejects a response without a usable result', () => {
    expect(parseVidsrcStream(null, 'h5kq')).toBeNull();
    expect(parseVidsrcStream({ result: false, sources: [] }, 'h5kq')).toBeNull();
    expect(parseVidsrcStream({ result: true, sources: [] }, 'h5kq')).toBeNull();
  });
});

describe('resolveVidsrcStream', () => {
  it('requests the first lane with the player key', async () => {
    const fetchMock = vi.fn(async () => json(MOVIE_RESPONSE)) as unknown as typeof fetch;

    const stream = await resolveVidsrcStream(request, fetchMock);
    expect(stream.lane).toBe('h5kq');

    const calls = (fetchMock as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls;
    expect(calls[0]?.[0]).toBe('https://vidprime.top/api/vidora/v1/movie/550?source=h5kq');
    expect(calls[0]?.[1]?.headers).toMatchObject({
      'x-player-key': expect.any(String),
    });
  });

  it('builds the TV episode route', async () => {
    const fetchMock = vi.fn(async () => json(MOVIE_RESPONSE)) as unknown as typeof fetch;

    await resolveVidsrcStream(
      { ...request, tmdbId: 1399, mediaType: 'tv', season: 1, episode: 2 },
      fetchMock,
    );

    const calls = (fetchMock as unknown as { mock: { calls: [string][] } }).mock.calls;
    expect(calls[0]?.[0]).toBe('https://vidprime.top/api/vidora/v1/tv/1399/1/2?source=h5kq');
  });

  it('tries the next lane when one returns a server error', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('source=x9pv')) return json(MOVIE_RESPONSE);
      return json({ error: 'bad gateway' }, 504);
    }) as unknown as typeof fetch;

    const stream = await resolveVidsrcStream(request, fetchMock);
    expect(stream.lane).toBe('x9pv');

    const calls = (fetchMock as unknown as { mock: { calls: [string][] } }).mock.calls;
    expect(calls.map((call) => call[0])).toEqual([
      'https://vidprime.top/api/vidora/v1/movie/550?source=h5kq',
      'https://vidprime.top/api/vidora/v1/movie/550?source=x9pv',
    ]);
  });

  it('falls back to a lane outside the verified list', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      return url.includes('source=p9fx') ? json(MOVIE_RESPONSE) : json({}, 502);
    }) as unknown as typeof fetch;

    const stream = await resolveVidsrcStream(request, fetchMock);
    expect(stream.lane).toBe('p9fx');
  });

  it('restricts resolution to the chosen lane', async () => {
    const fetchMock = vi.fn(async () => json(MOVIE_RESPONSE)) as unknown as typeof fetch;

    await resolveVidsrcStream({ ...request, lane: 'w7dn' }, fetchMock);

    const calls = (fetchMock as unknown as { mock: { calls: [string][] } }).mock.calls;
    expect(calls).toHaveLength(1);
    expect(calls[0]?.[0]).toContain('source=w7dn');
  });

  it('resolves the DASH Prime lane', async () => {
    const response = {
      ...MOVIE_RESPONSE,
      sources: [
        {
          url: 'https://pr1.flixcdn.cyou/dash-mpd?blob=example&filename=index_web.mpd',
          source: 'p9fx',
          tracks: [],
          qualities: [],
        },
      ],
    };
    const fetchMock = vi.fn(async () => json(response)) as unknown as typeof fetch;

    const stream = await resolveVidsrcStream({ ...request, lane: 'p9fx' }, fetchMock);
    expect(stream.format).toBe('dash');
    expect(stream.lane).toBe('p9fx');

    const calls = (fetchMock as unknown as { mock: { calls: [string][] } }).mock.calls;
    expect(calls[0]?.[0]).toContain('source=p9fx');
  });

  it('rejects an unknown lane before making a request', async () => {
    const fetchMock = vi.fn() as unknown as typeof fetch;

    await expect(
      resolveVidsrcStream({ ...request, lane: 'nope' }, fetchMock),
    ).rejects.toBeInstanceOf(VidsrcResolveError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('maps every sub-server from the provider menu', () => {
    expect(VIDSRC_SERVERS.map((server) => server.id)).toEqual([
      'h5kq',
      'x9pv',
      'p9fx',
      'w7dn',
      'b4tz',
      'c7hw',
      'd2lx',
      'vjej',
    ]);
  });

  it('rejects invalid ids and episode metadata', async () => {
    const fetchMock = vi.fn() as unknown as typeof fetch;

    await expect(resolveVidsrcStream({ ...request, tmdbId: 0 }, fetchMock)).rejects.toBeInstanceOf(
      VidsrcResolveError,
    );
    await expect(
      resolveVidsrcStream(
        { ...request, mediaType: 'tv', season: undefined, episode: undefined },
        fetchMock,
      ),
    ).rejects.toBeInstanceOf(VidsrcResolveError);
  });

  it('throws a typed error when every lane fails', async () => {
    const fetchMock = vi.fn(async () => json({}, 502)) as unknown as typeof fetch;

    await expect(resolveVidsrcStream(request, fetchMock)).rejects.toBeInstanceOf(
      VidsrcResolveError,
    );
  });
});
