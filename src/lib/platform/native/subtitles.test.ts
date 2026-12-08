import { describe, expect, it } from 'vitest';
import type { SubtitleSearchRequest } from '@/lib/subtitles/types';
import type { SecretKey, SecretsAdapter } from '../types';
import { createNativeSubtitles } from './subtitles';

const movie: SubtitleSearchRequest = {
  tmdbId: 550,
  imdbId: 'tt0137523',
  mediaType: 'movie',
  titles: ['Fight Club'],
  year: '1999',
  season: null,
  episode: null,
};

function secrets(values: Partial<Record<SecretKey, string>>): SecretsAdapter {
  return {
    async get(key) {
      return values[key] ?? null;
    },
    async exists(key) {
      return Boolean(values[key]);
    },
    async set(key, value) {
      values[key] = value;
    },
    async delete(key) {
      delete values[key];
    },
  };
}

type FetchHandler = (url: URL, init: RequestInit | undefined) => Response | Promise<Response>;

function fakeFetch(handler: FetchHandler): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const raw =
      typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    return handler(new URL(raw), init);
  }) as typeof fetch;
}

function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function make(handler: FetchHandler, values: Partial<Record<SecretKey, string>> = {}) {
  return createNativeSubtitles({
    secrets: secrets(values),
    fetch: fakeFetch(handler),
    builtinOpenSubtitlesKey: null,
    builtinWyzieKey: null,
  });
}

const wyzieRow = {
  url: 'https://sub.wyzie.io/file/abc.srt?token=1',
  language: 'ar',
  release: 'Fight.Club.1999.1080p',
  fileName: 'fight-club-ar.srt',
  downloadCount: 42,
  format: 'srt',
};

describe('native subtitle adapter', () => {
  it('reports unconfigured providers without a key', async () => {
    const subtitles = make(() => json({}));
    await expect(subtitles.status()).resolves.toEqual({
      openSubtitles: { configured: false, builtin: false, account: false },
      wyzie: { configured: false, builtin: false },
    });
  });

  it('reports a build-provided key as included', async () => {
    const subtitles = createNativeSubtitles({
      secrets: secrets({}),
      fetch: fakeFetch(() => json({})),
      builtinOpenSubtitlesKey: null,
      builtinWyzieKey: 'wyzie-build-key',
    });
    await expect(subtitles.status()).resolves.toMatchObject({
      wyzie: { configured: true, builtin: true },
    });
  });

  it('requires an OpenSubtitles account before searching with its key', async () => {
    const subtitles = make(() => json({}), { OpenSubtitlesApiKey: 'open-key' });
    await expect(subtitles.search(movie)).rejects.toMatchObject({
      code: 'missing_subtitle_account',
    });
  });

  it('searches Wyzie Arabic first and maps downloadable tracks', async () => {
    const seen: string[] = [];
    const subtitles = make((url) => {
      seen.push(url.searchParams.get('language') ?? '');
      return json([{ ...wyzieRow, language: url.searchParams.get('language') }]);
    }, { WyzieApiKey: 'wyzie-key' });

    const tracks = await subtitles.search(movie);
    expect(seen).toEqual(['ar', 'en']);
    expect(tracks).toHaveLength(2);
    expect(tracks[0]).toMatchObject({
      provider: 'wyzie',
      language: 'ar',
      release: 'Fight.Club.1999.1080p',
      downloadCount: 42,
      format: 'srt',
    });
    expect(tracks[0]?.provider === 'wyzie' && tracks[0].url).toContain('wyzie.io');
  });

  it('downloads a Wyzie file as bytes', async () => {
    const subtitles = make(() => new Response('1\n00:00:01,000 --> 00:00:02,000\nHello\n'));
    const file = await subtitles.download({
      provider: 'wyzie',
      url: wyzieRow.url,
    });
    expect(file.fileName).toBe('wyzie-subtitle.srt');
    expect(new TextDecoder().decode(file.bytes)).toContain('Hello');
  });

  it('signs in and downloads an OpenSubtitles file', async () => {
    const calls: Array<{ url: URL; method: string; auth: string | null; apiKey: string | null }> =
      [];
    const subtitles = make(
      (url, init) => {
        calls.push({
          url,
          method: init?.method ?? 'GET',
          auth: new Headers(init?.headers).get('authorization'),
          apiKey: new Headers(init?.headers).get('api-key'),
        });
        if (url.pathname.endsWith('/login')) return json({ token: 'token-1' });
        if (url.pathname.endsWith('/download')) {
          return json({
            link: 'https://www.opensubtitles.org/download/file/99',
            file_name: 'fight-club.srt',
          });
        }
        return new Response('1\n00:00:01,000 --> 00:00:02,000\nHello\n');
      },
      {
        OpenSubtitlesApiKey: 'open-key',
        OpenSubtitlesUsername: 'user',
        OpenSubtitlesPassword: 'secret',
      },
    );

    const file = await subtitles.download({ provider: 'opensubtitles', fileId: 99 });
    expect(file.fileName).toBe('fight-club.srt');
    expect(new TextDecoder().decode(file.bytes)).toContain('Hello');

    const login = calls.find((call) => call.url.pathname.endsWith('/login'));
    const download = calls.find((call) => call.url.pathname.endsWith('/download'));
    const fileCall = calls.find((call) => call.url.host === 'www.opensubtitles.org');
    expect(login?.method).toBe('POST');
    expect(login?.apiKey).toBe('open-key');
    expect(download?.auth).toBe('Bearer token-1');
    expect(fileCall?.auth).toBe('Bearer token-1');
    expect(fileCall?.apiKey).toBe('open-key');
  });

  it('follows only allowed download redirects', async () => {
    const subtitles = make(() => {
      return new Response(null, {
        status: 302,
        headers: { location: 'https://evil.example/subtitle.srt' },
      });
    });

    await expect(
      subtitles.download({ provider: 'wyzie', url: wyzieRow.url }),
    ).rejects.toMatchObject({ code: 'upstream' });
  });

  it('maps a rejected account to the settings reason', async () => {
    const subtitles = make(
      (url) => {
        if (url.pathname.endsWith('/login')) return json({ message: 'bad' }, 401);
        return json({});
      },
      { OpenSubtitlesApiKey: 'open-key' },
    );
    await expect(subtitles.validateAccount('user', 'wrong')).resolves.toEqual({
      ok: false,
      reason: 'invalid-account',
    });
  });

  it('accepts a Wyzie key when the sample search authenticates', async () => {
    const subtitles = make((url) =>
      url.pathname === '/search' ? json([]) : json({}, 403),
    );
    await expect(subtitles.validateWyzieKey('good-key')).resolves.toBe(true);
  });
});
