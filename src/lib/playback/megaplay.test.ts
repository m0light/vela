import { createCipheriv, webcrypto } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearMegaplayCache,
  decryptMegaplaySources,
  MEGAPLAY_SERVERS,
  MegaplayResolveError,
  parseMegaplayFileId,
  resolveMegaplayStream,
} from './megaplay';
import { seasonFromTitle } from './titles';

beforeAll(() => {
  vi.stubGlobal('crypto', webcrypto);
});

afterAll(() => {
  vi.unstubAllGlobals();
});

beforeEach(() => {
  clearMegaplayCache();
});

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function html(body: string, status = 200): Response {
  return new Response(body, { status, headers: { 'content-type': 'text/html' } });
}

function encryptFile(file: string): string {
  const key = Buffer.alloc(32);
  Buffer.from('i?LMTAx0Q6,:}50U').copy(key);
  const iv = Buffer.from("W0;27ToaUpl_P%'c");
  const cipher = createCipheriv('aes-256-cbc', key, iv);
  return Buffer.concat([cipher.update(JSON.stringify({ file })), cipher.final()]).toString(
    'base64url',
  );
}

const ENCRYPTED_MASTER = encryptFile('https://cdn.example/anime/master.m3u8');
const PLAYER_HTML =
  '<div class="mg3-player"><div id="megaplay-player" data-id="12345" data-realid="999"></div></div>';

const SEARCH = {
  anime: [
    {
      id: 1103,
      slug: 'jujutsu-kaisen-tv',
      title: 'Jujutsu Kaisen (TV)',
      type: 'TV',
      year: 2020,
    },
    {
      id: 6542,
      slug: 'jujutsu-kaisen-2nd-season',
      title: 'Jujutsu Kaisen 2nd Season',
      type: 'TV',
      year: 2023,
    },
    {
      id: 6688,
      slug: 'jujutsu-kaisen-0-movie',
      title: 'Jujutsu Kaisen 0 Movie',
      type: 'Movie',
      year: 2021,
    },
    {
      id: 1551,
      slug: 'demon-slayer',
      title: 'Demon Slayer: Kimetsu no Yaiba',
      type: 'TV',
      year: 2019,
    },
    {
      id: 7024,
      slug: 'demon-slayer-entertainment-district-arc',
      title: 'Demon Slayer: Entertainment District Arc',
      type: 'TV',
      year: 2021,
    },
    {
      id: 1221,
      slug: 'd-gray-man-3hhdl',
      title: 'D.Gray-man',
      type: 'TV',
      year: 2006,
    },
  ],
};

function detail(slug: string, id: number, title: string, sId: number): unknown {
  return {
    anime: [
      {
        id,
        slug,
        title,
        type: 'TV',
        mal_id: 51009,
        chapters: [
          { id: id * 10, chapter_number: '1', s_id: sId, is_sub: 1, is_dub: 1 },
          { id: id * 10 + 1, chapter_number: '2', s_id: sId + 1, is_sub: 1, is_dub: 1 },
        ],
      },
    ],
  };
}

const DETAILS: Readonly<Record<string, unknown>> = {
  'jujutsu-kaisen-2nd-season': detail(
    'jujutsu-kaisen-2nd-season',
    6542,
    'Jujutsu Kaisen 2nd Season',
    999,
  ),
  'demon-slayer-entertainment-district-arc': detail(
    'demon-slayer-entertainment-district-arc',
    7024,
    'Demon Slayer: Entertainment District Arc',
    777,
  ),
  'd-gray-man-3hhdl': {
    anime: [
      {
        id: 1221,
        slug: 'd-gray-man-3hhdl',
        title: 'D.Gray-man',
        type: 'TV',
        mal_id: 1482,
        chapters: Array.from({ length: 103 }, (_, index) => ({
          id: 21533 + index,
          chapter_number: String(index + 1),
          s_id: 9001 + index,
          is_sub: 1,
          is_dub: 1,
        })),
      },
    ],
  },
};

function createFetch(options: { subFails?: boolean; stFails?: boolean } = {}): {
  calls: string[];
  fetchImpl: typeof fetch;
} {
  const calls: string[] = [];
  const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    if (url.startsWith('https://kotoplay.to/data/browse?')) return json(SEARCH);
    if (url.startsWith('https://kotoplay.to/data/anime?slug=')) {
      const slug = decodeURIComponent(url.split('slug=')[1] ?? '');
      const payload = DETAILS[slug];
      if (!payload) throw new Error(`unexpected detail ${slug}`);
      return json(payload);
    }
    if (url.startsWith('https://megaplay.buzz/stream/s-2/')) {
      if (options.subFails && url.includes('/sub?')) return html('gone', 410);
      return html(PLAYER_HTML);
    }
    if (url.startsWith('https://megaplay.buzz/stream/getSources?')) {
      if (options.stFails && url.includes('st=other')) {
        return json({ error: 'Forbidden' }, 403);
      }
      return json({ enc: ENCRYPTED_MASTER, image: 'https://img.example/thumb.jpg' });
    }
    throw new Error(`unexpected request ${url}`);
  }) as unknown as typeof fetch;
  return { calls, fetchImpl };
}

describe('seasonFromTitle', () => {
  it('reads named, ordinal, numeric and roman seasons', () => {
    expect(seasonFromTitle('Attack on Titan Season 3')).toBe(3);
    expect(seasonFromTitle('Jujutsu Kaisen 2nd Season')).toBe(2);
    expect(seasonFromTitle('My Hero Academia 2')).toBe(2);
    expect(seasonFromTitle('Mob Psycho 100 II')).toBe(2);
    expect(seasonFromTitle('Solo Leveling Season 2: Arise from the Shadow')).toBe(2);
  });

  it('does not mistake a title number or a movie numeral for a season', () => {
    expect(seasonFromTitle('Mob Psycho 100')).toBeNull();
    expect(seasonFromTitle('Jujutsu Kaisen 0 Movie')).toBeNull();
    expect(seasonFromTitle('Demon Slayer: Entertainment District Arc')).toBeNull();
  });
});

describe('parseMegaplayFileId', () => {
  it('reads the file id from the player element', () => {
    expect(parseMegaplayFileId(PLAYER_HTML)).toBe('12345');
  });

  it('rejects pages without a numeric player id', () => {
    expect(parseMegaplayFileId('<html>blocked</html>')).toBeNull();
    expect(parseMegaplayFileId('<div id="megaplay-player" data-id="no"></div>')).toBeNull();
  });
});

describe('decryptMegaplaySources', () => {
  it('decrypts the HLS master playlist', async () => {
    await expect(decryptMegaplaySources(ENCRYPTED_MASTER)).resolves.toBe(
      'https://cdn.example/anime/master.m3u8',
    );
  });

  it('ignores missing or malformed payloads', async () => {
    await expect(decryptMegaplaySources(null)).resolves.toBeNull();
    await expect(decryptMegaplaySources('not-ciphertext')).resolves.toBeNull();
  });
});

describe('resolveMegaplayStream', () => {
  const request = {
    tmdbId: 95479,
    mediaType: 'tv' as const,
    season: 2,
    episode: 1,
    titles: ['Jujutsu Kaisen'],
    year: 2020,
  };

  it('resolves the season-specific KotoPlay entry through MegaPlay', async () => {
    const { calls, fetchImpl } = createFetch();
    const stream = await resolveMegaplayStream(request, fetchImpl);

    expect(stream).toMatchObject({
      url: 'https://cdn.example/anime/master.m3u8',
      sources: [],
      thumbnail: 'https://img.example/thumb.jpg',
      lane: 'sub',
      format: 'hls',
    });
    expect(calls).toContain('https://megaplay.buzz/stream/s-2/999/sub?anitube=true&atpv=51');
    expect(calls).toContain(
      'https://megaplay.buzz/stream/getSources?id=12345&platform=OTHER&st=other',
    );
  });

  it('falls back to the dub track when the sub embed is gone', async () => {
    const { calls, fetchImpl } = createFetch({ subFails: true });
    const stream = await resolveMegaplayStream(request, fetchImpl);

    expect(stream.lane).toBe('dub');
    expect(calls).toContain('https://megaplay.buzz/stream/s-2/999/dub?anitube=true&atpv=51');
  });

  it('retries getSources without st=other when the AJAX-only check rejects it', async () => {
    const { calls, fetchImpl } = createFetch({ stFails: true });
    const stream = await resolveMegaplayStream(request, fetchImpl);

    expect(stream.url).toBe('https://cdn.example/anime/master.m3u8');
    expect(calls).toContain(
      'https://megaplay.buzz/stream/getSources?id=12345&platform=OTHER&st=other',
    );
    expect(calls).toContain('https://megaplay.buzz/stream/getSources?id=12345&platform=OTHER');
  });

  it('uses the TMDB season name to pick an arc entry', async () => {
    const { fetchImpl } = createFetch();
    const stream = await resolveMegaplayStream(
      {
        tmdbId: 85937,
        mediaType: 'tv',
        season: 3,
        episode: 1,
        seasonTitle: 'Entertainment District Arc',
        titles: ['Demon Slayer: Kimetsu no Yaiba'],
        year: 2019,
      },
      fetchImpl,
    );

    expect(stream.lane).toBe('sub');
    expect(stream.url).toBe('https://cdn.example/anime/master.m3u8');
  });

  it('uses the absolute episode for a single catalog entry with split TMDB seasons', async () => {
    const { calls, fetchImpl } = createFetch();
    const stream = await resolveMegaplayStream(
      {
        tmdbId: 34141,
        mediaType: 'tv',
        season: 2,
        episode: 1,
        seasonTitle: 'Season 2',
        absoluteEpisode: 52,
        titles: ['D.Gray-man'],
        year: 2006,
      },
      fetchImpl,
    );

    expect(stream.lane).toBe('sub');
    // Chapter 52 of the single 103-episode KotoPlay entry.
    expect(calls).toContain('https://megaplay.buzz/stream/s-2/9052/sub?anitube=true&atpv=51');
  });

  it('rejects an unknown audio track before making a request', async () => {
    const fetchImpl = vi.fn() as unknown as typeof fetch;

    await expect(
      resolveMegaplayStream({ ...request, lane: 'german' }, fetchImpl),
    ).rejects.toBeInstanceOf(MegaplayResolveError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('rejects invalid ids before making a request', async () => {
    const fetchImpl = vi.fn() as unknown as typeof fetch;

    await expect(
      resolveMegaplayStream({ ...request, tmdbId: 0 }, fetchImpl),
    ).rejects.toBeInstanceOf(MegaplayResolveError);
    await expect(
      resolveMegaplayStream({ ...request, season: undefined, episode: undefined }, fetchImpl),
    ).rejects.toBeInstanceOf(MegaplayResolveError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('exposes the two audio lanes', () => {
    expect(MEGAPLAY_SERVERS.map((server) => server.id)).toEqual(['sub', 'dub']);
  });
});
