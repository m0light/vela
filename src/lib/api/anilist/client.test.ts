import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';
import { configureMetadataCache } from '@/lib/api/tmdb/cache';
import { MemoryRepository } from '@/lib/db/memory';
import { server } from '@/test/msw';
import { anilistQuery } from './client';

const ENDPOINT = 'https://graphql.anilist.co';

afterEach(() => {
  configureMetadataCache(null);
});

describe('anilistQuery', () => {
  it('posts the query and reuses the metadata cache', async () => {
    let calls = 0;
    server.use(
      http.post(ENDPOINT, async ({ request }) => {
        calls += 1;
        const body = (await request.json()) as {
          query: string;
          variables: Record<string, unknown>;
        };
        expect(body.query).toContain('Media');
        expect(body.variables).toEqual({ id: 154587 });
        return HttpResponse.json({ data: { Media: { id: 154587 } } });
      }),
    );
    const repo = new MemoryRepository();
    configureMetadataCache(repo.metadataCache);

    await expect(
      anilistQuery('query { Media { id } }', { id: 154587 }, { cacheKey: 'one' }),
    ).resolves.toEqual({ Media: { id: 154587 } });
    await expect(
      anilistQuery('query { Media { id } }', { id: 154587 }, { cacheKey: 'one' }),
    ).resolves.toEqual({ Media: { id: 154587 } });
    expect(calls).toBe(1);
  });

  it('maps rate limits and GraphQL errors to AppError codes', async () => {
    server.use(
      http.post(
        ENDPOINT,
        () => new HttpResponse(null, { status: 429, headers: { 'Retry-After': '7' } }),
      ),
    );
    await expect(anilistQuery('query { x }', {}, { cacheKey: 'two' })).rejects.toMatchObject({
      code: 'rate_limited',
      retryAfter: 7,
    });

    server.use(http.post(ENDPOINT, () => HttpResponse.json({ errors: [{ message: 'bad' }] })));
    await expect(anilistQuery('query { x }', {}, { cacheKey: 'three' })).rejects.toMatchObject({
      code: 'server',
    });
  });
});
