import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { server } from '@/test/msw';
import { tmdbGet, validateTmdbKey } from './client';

const CONFIG_URL = 'https://api.themoviedb.org/3/configuration';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('tmdbGet in browser mode', () => {
  it('sends the built-in read token as a bearer header', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'eyJhbGci.test.token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');

    let authorization: string | null = null;
    server.use(
      http.get(CONFIG_URL, ({ request }) => {
        authorization = request.headers.get('authorization');
        return HttpResponse.json({ images: { secure_base_url: 'https://image.tmdb.org/t/p/' } });
      }),
    );

    await expect(tmdbGet('/configuration')).resolves.toMatchObject({
      images: { secure_base_url: 'https://image.tmdb.org/t/p/' },
    });
    expect(authorization).toBe('Bearer eyJhbGci.test.token');
  });

  it('falls back to the v3 key and sanitizes caller flags', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', '');
    vi.stubEnv('VELA_TMDB_API_KEY', 'build-key');

    let url: URL | undefined;
    server.use(
      http.get('https://api.themoviedb.org/3/movie/550', ({ request }) => {
        url = new URL(request.url);
        return HttpResponse.json({ id: 550 });
      }),
    );

    await tmdbGet('/movie/550', {
      language: 'en-US',
      api_key: 'caller-key',
      include_adult: 'true',
    });

    expect(url?.searchParams.get('api_key')).toBe('build-key');
    expect(url?.searchParams.get('include_adult')).toBe('true');
    expect(url?.searchParams.get('language')).toBe('en-US');
  });

  it('falls back to include_adult=false for unrecognized values', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'token');

    let url: URL | undefined;
    server.use(
      http.get('https://api.themoviedb.org/3/search/multi', ({ request }) => {
        url = new URL(request.url);
        return HttpResponse.json({ page: 1, results: [] });
      }),
    );

    await tmdbGet('/search/multi', { include_adult: 'yes' });
    expect(url?.searchParams.get('include_adult')).toBe('false');
  });

  it('reports a missing credential instead of making a request', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', '');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    await expect(tmdbGet('/configuration')).rejects.toMatchObject({ code: 'missing_key' });
  });

  it('maps HTTP failures to the shared error codes', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'token');
    server.use(http.get(CONFIG_URL, () => new HttpResponse(null, { status: 401 })));
    await expect(tmdbGet('/configuration')).rejects.toMatchObject({ code: 'invalid_key' });

    server.use(
      http.get(
        CONFIG_URL,
        () => new HttpResponse(null, { status: 429, headers: { 'Retry-After': '12' } }),
      ),
    );
    await expect(tmdbGet('/configuration')).rejects.toMatchObject({
      code: 'rate_limited',
      retryAfter: 12,
    });

    server.use(http.get(CONFIG_URL, () => new HttpResponse(null, { status: 503 })));
    await expect(tmdbGet('/configuration')).rejects.toMatchObject({ code: 'upstream' });
  });

  it('rejects absolute or query-bearing paths before fetching', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'token');
    await expect(tmdbGet('https://evil.test/steal')).rejects.toMatchObject({
      code: 'invalid_input',
    });
    await expect(tmdbGet('/movie/550?api_key=x')).rejects.toMatchObject({ code: 'invalid_input' });
  });
});

describe('validateTmdbKey', () => {
  it('rejects values that cannot be a key or a read token without a request', async () => {
    await expect(validateTmdbKey('nope')).resolves.toBe(false);
  });

  it('checks the supplied credential against /configuration', async () => {
    let authorization: string | null = null;
    server.use(
      http.get(CONFIG_URL, ({ request }) => {
        authorization = request.headers.get('authorization');
        return HttpResponse.json({});
      }),
    );

    await expect(validateTmdbKey(' eyJhbGci.payload.signature ')).resolves.toBe(true);
    expect(authorization).toBe('Bearer eyJhbGci.payload.signature');
  });

  it('returns false when TMDB rejects the credential', async () => {
    server.use(http.get(CONFIG_URL, () => new HttpResponse(null, { status: 401 })));
    await expect(validateTmdbKey('f6886993259b17878d09fbe4179441e0')).resolves.toBe(false);
  });
});
