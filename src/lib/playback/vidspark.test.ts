import { describe, expect, it, vi } from 'vitest';
import { resolveVidsparkStream, VidsparkResolveError, VIDSPARK_SERVERS } from './vidspark';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const RESPONSE = {
  result: true,
  type: 'movie',
  title: 'Fight Club',
  tmdb_id: '550',
  imdb_id: 'tt0137523',
  year: 1999,
  view_type: 'movie',
  view_id: 7476,
  sources: [
    {
      file_code: '194l842aw8ib',
      url: 'https://paretocdn.site/hls2/02/00006/194l842aw8ib_o/master.m3u8?t=token',
      source: 'vidora',
      tracks: [],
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

describe('resolveVidsparkStream', () => {
  it('requests the movie endpoint with the player key', async () => {
    const fetchMock = vi.fn(async () => json(RESPONSE)) as unknown as typeof fetch;

    const stream = await resolveVidsparkStream(request, fetchMock);
    expect(stream.url).toContain('paretocdn.site');
    expect(stream.lane).toBeNull();

    const calls = (fetchMock as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls;
    expect(calls[0]?.[0]).toBe('https://vidspark.to/api/vidora/v1/movie/550');
    expect(calls[0]?.[1]?.headers).toMatchObject({
      'x-player-key': expect.any(String),
    });
  });

  it('builds the TV episode route', async () => {
    const fetchMock = vi.fn(async () => json(RESPONSE)) as unknown as typeof fetch;

    await resolveVidsparkStream(
      { ...request, tmdbId: 1399, mediaType: 'tv', season: 1, episode: 2 },
      fetchMock,
    );

    const calls = (fetchMock as unknown as { mock: { calls: [string][] } }).mock.calls;
    expect(calls[0]?.[0]).toBe('https://vidspark.to/api/vidora/v1/tv/1399/1/2');
  });

  it('has no selectable lanes', () => {
    expect(VIDSPARK_SERVERS).toEqual([]);
  });

  it('rejects invalid ids and episode metadata', async () => {
    const fetchMock = vi.fn() as unknown as typeof fetch;

    await expect(
      resolveVidsparkStream({ ...request, tmdbId: 0 }, fetchMock),
    ).rejects.toBeInstanceOf(VidsparkResolveError);
    await expect(
      resolveVidsparkStream(
        { ...request, mediaType: 'tv', season: undefined, episode: undefined },
        fetchMock,
      ),
    ).rejects.toBeInstanceOf(VidsparkResolveError);
  });

  it('throws a typed error when the provider returns no source', async () => {
    const fetchMock = vi.fn(async () => json({}, 502)) as unknown as typeof fetch;

    await expect(resolveVidsparkStream(request, fetchMock)).rejects.toBeInstanceOf(
      VidsparkResolveError,
    );
  });
});
