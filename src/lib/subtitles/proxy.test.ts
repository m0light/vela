import { describe, expect, it } from 'vitest';
import { SubtitleProxy } from './proxy';
import type { SubtitleSearchRequest } from './types';

const episodeRequest: SubtitleSearchRequest = {
  tmdbId: 34105,
  imdbId: 'tt0159145',
  mediaType: 'tv',
  titles: ['Golden Boy'],
  year: '1995',
  season: 1,
  episode: 1,
};

function subtitleItem(release: string, fileId: number, language = 'ar'): unknown {
  return {
    attributes: {
      language,
      release,
      files: [{ file_id: fileId, file_name: `${release}.srt` }],
      hearing_impaired: false,
      download_count: 62,
      format: 'srt',
    },
  };
}

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

function urlOf(input: RequestInfo | URL): URL {
  if (input instanceof URL) return input;
  if (typeof input === 'string') return new URL(input);
  return new URL(input.url);
}

function createProxy(fakeFetch: typeof fetch): SubtitleProxy {
  return new SubtitleProxy({
    fetch: fakeFetch,
    userAgent: 'Vela test',
    credentials: async () => ({
      openSubtitles: {
        key: 'test-key',
        builtin: false,
        account: { username: 'user', password: 'pass' },
      },
      wyzie: { key: null, builtin: false },
    }),
    fail: (code, message) => Object.assign(new Error(message ?? code), { code }),
  });
}

describe('SubtitleProxy OpenSubtitles fallback', () => {
  it('finds show-level Arabic files when the episode search is empty', async () => {
    const calls: URL[] = [];
    const fakeFetch = (async (input: RequestInfo | URL) => {
      const url = urlOf(input);
      calls.push(url);
      if (url.searchParams.has('type')) return json({ data: [] });
      if (url.searchParams.get('languages') === 'ar') {
        return json({
          data: [
            subtitleItem('goldenboy Ova (1)', 10506759),
            subtitleItem('goldenboy Ova (2)', 10506762),
          ],
        });
      }
      return json({ data: [] });
    }) as typeof fetch;

    const tracks = await createProxy(fakeFetch).search(episodeRequest);

    expect(tracks).toHaveLength(1);
    expect(tracks[0]).toMatchObject({
      provider: 'opensubtitles',
      fileId: 10506759,
      language: 'ar',
      release: 'goldenboy Ova (1)',
    });
    expect(calls.filter((url) => url.searchParams.has('type'))).toHaveLength(2);
    expect(calls.filter((url) => url.searchParams.get('imdb_id') === '0159145')).toHaveLength(2);
  });

  it('uses only the exact episode search when it already has results', async () => {
    const calls: URL[] = [];
    const fakeFetch = (async (input: RequestInfo | URL) => {
      const url = urlOf(input);
      calls.push(url);
      const language = url.searchParams.get('languages') ?? 'ar';
      if (url.searchParams.has('type')) {
        return json({
          data: [subtitleItem(`Show.S01E01.${language}`, language === 'ar' ? 11 : 12, language)],
        });
      }
      return json({ data: [] });
    }) as typeof fetch;

    const tracks = await createProxy(fakeFetch).search(episodeRequest);

    expect(tracks.map((track) => track.language)).toEqual(['ar', 'en']);
    expect(calls).toHaveLength(2);
    expect(calls.every((url) => url.searchParams.has('type'))).toBe(true);
  });

  it('drops fallback files that belong to another episode', async () => {
    const fakeFetch = (async (input: RequestInfo | URL) => {
      const url = urlOf(input);
      if (url.searchParams.has('type')) return json({ data: [] });
      if (url.searchParams.get('languages') === 'ar') {
        return json({ data: [subtitleItem('GOT.S0802.MEMENTO', 999)] });
      }
      return json({ data: [] });
    }) as typeof fetch;

    const tracks = await createProxy(fakeFetch).search(episodeRequest);

    expect(tracks).toEqual([]);
  });
});
