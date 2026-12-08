import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearSettlarCache,
  resolveSettlarStream,
  SETTLAR_SERVERS,
  SettlarResolveError,
} from './settlar';
import type { NativeStreamRequest } from './types';

const STREAM_URL = 'https://media.settlar.io/v1/object/master.m3u8';

interface AnimeItem {
  id: number;
  source: string;
  routeId: string;
  title: string;
  native?: string;
  providerTitles?: string[];
  year?: number;
  type?: string;
  episodeCount?: number;
  subCount?: number;
  dubCount?: number;
}

const ITEMS: AnimeItem[] = [
  {
    id: 1333,
    source: 'settlar',
    routeId: 'baccano-1333-saozcd',
    title: 'Baccano!',
    native: 'バッカーノ!',
    year: 2007,
    type: 'TV',
    episodeCount: 13,
    subCount: 13,
    dubCount: 13,
  },
  {
    id: 1221,
    source: 'settlar',
    routeId: 'd-gray-man-1221-cfwitv',
    title: 'D.Gray-man',
    native: 'ディー・グレイマン',
    year: 2006,
    type: 'TV',
    episodeCount: 103,
    subCount: 103,
    dubCount: 103,
  },
  {
    id: 1631,
    source: 'settlar',
    routeId: 'attack-on-titan-1631-ozkign',
    title: 'Attack on Titan',
    year: 2013,
    type: 'TV',
    episodeCount: 25,
    subCount: 25,
    dubCount: 25,
  },
  {
    id: 1632,
    source: 'settlar',
    routeId: 'attack-on-titan-season-2',
    title: 'Attack on Titan Season 2',
    year: 2017,
    type: 'TV',
    episodeCount: 12,
    subCount: 12,
    dubCount: 12,
  },
  {
    id: 1633,
    source: 'settlar',
    routeId: 'attack-on-titan-season-3',
    title: 'Attack on Titan Season 3',
    year: 2018,
    type: 'TV',
    episodeCount: 12,
    subCount: 12,
    dubCount: 12,
  },
  {
    id: 1634,
    source: 'anilist',
    routeId: 'attack-on-titan-season-3-part-2',
    title: 'Attack on Titan Season 3 Part 2',
    year: 2019,
    type: 'TV',
    episodeCount: 10,
    subCount: 10,
    dubCount: 10,
  },
  {
    id: 1635,
    source: 'settlar',
    routeId: 'attack-on-titan-final-season-part-1',
    title: 'Attack on Titan: Final Season, Part 1',
    year: 2021,
    type: 'TV',
    episodeCount: 16,
    subCount: 16,
    dubCount: 16,
  },
  {
    id: 1636,
    source: 'settlar',
    routeId: 'attack-on-titan-final-season-part-2',
    title: 'Attack on Titan: Final Season, Part 2',
    year: 2022,
    type: 'TV',
    episodeCount: 12,
    subCount: 12,
    dubCount: 12,
  },
  {
    id: 1637,
    source: 'settlar',
    routeId: 'attack-on-titan-final-season-part-3',
    title: 'Attack on Titan: The Final Season Part 3',
    year: 2023,
    type: 'TV',
    episodeCount: 2,
    subCount: 2,
    dubCount: 2,
  },
  {
    id: 9547,
    source: 'settlar',
    routeId: 'jujutsu-kaisen-2020',
    title: 'JUJUTSU KAISEN',
    year: 2020,
    type: 'TV',
    episodeCount: 24,
    subCount: 24,
    dubCount: 24,
  },
  {
    id: 9548,
    source: 'settlar',
    routeId: 'jujutsu-kaisen-2nd-season',
    title: 'Jujutsu Kaisen 2nd Season',
    year: 2023,
    type: 'TV',
    episodeCount: 23,
    subCount: 23,
    dubCount: 23,
  },
  {
    id: 5061,
    source: 'settlar',
    routeId: 'baa-cha-no-kingyo-5061-rhsbmq',
    title: 'Baa-cha no Kingyo',
    year: 2012,
    type: 'ONA',
    episodeCount: 1,
    subCount: 1,
    dubCount: 0,
  },
  {
    id: 9001,
    source: 'settlar',
    routeId: 'dub-only-show-9001',
    title: 'Dub Only Show',
    year: 2024,
    type: 'TV',
    episodeCount: 12,
    subCount: 0,
    dubCount: 12,
  },
  {
    id: 60,
    source: 'settlar',
    routeId: 'a-silent-voice-60-lnnuft',
    title: 'A Silent Voice',
    year: 2016,
    type: 'Movie',
    episodeCount: 1,
    subCount: 1,
    dubCount: 1,
  },
];

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function createFetch() {
  const calls: string[] = [];
  const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    calls.push(url.href);

    if (url.pathname === '/api/anime/search') {
      return json({ items: ITEMS });
    }

    if (url.pathname.startsWith('/api/anime/playback-bootstrap/settlar/')) {
      const routeId = decodeURIComponent(url.pathname.split('/').pop() ?? '');
      const item = ITEMS.find((candidate) => candidate.routeId === routeId);
      if (!item) return json({ error: 'invalid playback bootstrap request' }, 400);

      const episode = Number(url.searchParams.get('ep') ?? '1');
      const lane = url.searchParams.get('lang') === 'dub' ? 'dub' : 'sub';
      const sub = (item.subCount ?? 0) > 0;
      const dub = (item.dubCount ?? 0) > 0;
      const effective = lane === 'sub' ? (sub ? 'sub' : 'dub') : dub ? 'dub' : 'sub';

      return json({
        source: 'settlar',
        episode,
        effectiveLanguage: effective,
        availability: { sub, dub },
        settlarSelection: `selection-${routeId}-${episode}-${lane}`,
      });
    }

    if (url.pathname === '/api/anime/settlar/preview-session') {
      const episode = url.searchParams.get('ep') ?? '1';
      const channel = url.searchParams.get('channel') ?? 'sub';
      return json({
        embedUrl: `https://embed.settlar.io/embed/v1?t=token-${episode}-${channel}`,
        expiresAt: 1,
        provider: 'anipm',
      });
    }

    if (url.pathname === '/api/embed/session') {
      return json({ kind: 'hls', source: STREAM_URL });
    }

    throw new Error(`unexpected request ${url.href}`);
  }) as unknown as typeof fetch;

  return { calls, fetchImpl };
}

function request(
  overrides: Partial<NativeStreamRequest> & { titles: string[] },
): NativeStreamRequest {
  return { tmdbId: 1, mediaType: 'tv', ...overrides };
}

function bootstrapCalls(calls: readonly string[]): string[] {
  return calls.filter((call) => call.includes('/api/anime/playback-bootstrap/'));
}

beforeEach(() => {
  clearSettlarCache();
});

describe('SETTLAR_SERVERS', () => {
  it('exposes the two audio lanes', () => {
    expect(SETTLAR_SERVERS.map((server) => server.id)).toEqual(['sub', 'dub']);
  });
});

describe('resolveSettlarStream', () => {
  it('resolves a catalog episode through the signed embed session', async () => {
    const { calls, fetchImpl } = createFetch();
    const stream = await resolveSettlarStream(
      request({
        tmdbId: 34121,
        season: 1,
        episode: 1,
        titles: ['Baccano!', 'バッカーノ!'],
        year: 2007,
      }),
      fetchImpl,
    );

    expect(stream).toMatchObject({ url: STREAM_URL, lane: 'sub', format: 'hls' });
    expect(calls).toContain(
      'https://anipm.pk/api/anime/playback-bootstrap/settlar/baccano-1333-saozcd?ep=1&lang=sub&core=0',
    );
    expect(calls).toContain(
      'https://anipm.pk/api/anime/settlar/preview-session?selection=selection-baccano-1333-saozcd-1-sub&provider=anipm&ep=1&channel=sub&telemetry=0',
    );
    expect(calls).toContain('https://embed.settlar.io/api/embed/session?t=token-1-sub');
  });

  it('matches a catalog native title when the localized title is non-Latin', async () => {
    const { calls, fetchImpl } = createFetch();
    const stream = await resolveSettlarStream(
      request({
        tmdbId: 34121,
        season: 1,
        episode: 1,
        titles: ['الفيضان', 'バッカーノ!'],
        year: 2007,
      }),
      fetchImpl,
    );

    expect(stream).toMatchObject({ url: STREAM_URL, lane: 'sub', format: 'hls' });
    expect(bootstrapCalls(calls)).toContain(
      'https://anipm.pk/api/anime/playback-bootstrap/settlar/baccano-1333-saozcd?ep=1&lang=sub&core=0',
    );
  });

  it('uses the absolute episode for a single entry with split TMDB seasons', async () => {
    const { calls, fetchImpl } = createFetch();
    await resolveSettlarStream(
      request({
        tmdbId: 34141,
        season: 2,
        episode: 1,
        seasonTitle: 'Season 2',
        absoluteEpisode: 52,
        titles: ['D.Gray-man'],
        year: 2006,
      }),
      fetchImpl,
    );

    expect(bootstrapCalls(calls)).toContain(
      'https://anipm.pk/api/anime/playback-bootstrap/settlar/d-gray-man-1221-cfwitv?ep=52&lang=sub&core=0',
    );
  });

  it('falls back to the dub lane when the sub track is unavailable', async () => {
    const { calls, fetchImpl } = createFetch();
    const stream = await resolveSettlarStream(
      request({
        tmdbId: 9001,
        season: 1,
        episode: 1,
        titles: ['Dub Only Show'],
        year: 2024,
      }),
      fetchImpl,
    );

    expect(stream.lane).toBe('dub');
    expect(bootstrapCalls(calls).some((call) => call.includes('&lang=dub&'))).toBe(true);
  });

  it('rejects a forced lane the catalog cannot serve', async () => {
    const { fetchImpl } = createFetch();
    await expect(
      resolveSettlarStream(
        request({
          tmdbId: 38080,
          season: 1,
          episode: 1,
          titles: ['Baa-cha no Kingyo'],
          year: 2012,
          lane: 'dub',
        }),
        fetchImpl,
      ),
    ).rejects.toBeInstanceOf(SettlarResolveError);
  });

  it('maps a part-split final season from the absolute episode', async () => {
    const { calls, fetchImpl } = createFetch();
    await resolveSettlarStream(
      request({
        tmdbId: 1429,
        season: 4,
        episode: 17,
        seasonTitle: 'The Final Season',
        absoluteEpisode: 76,
        titles: ['Attack on Titan'],
        year: 2013,
      }),
      fetchImpl,
    );

    expect(bootstrapCalls(calls)).toContain(
      'https://anipm.pk/api/anime/playback-bootstrap/settlar/attack-on-titan-final-season-part-2?ep=1&lang=sub&core=0',
    );
  });

  it('maps a merged TMDB season onto the catalog season that follows it', async () => {
    const { calls, fetchImpl } = createFetch();
    await resolveSettlarStream(
      request({
        tmdbId: 95479,
        season: 1,
        episode: 25,
        seasonTitle: 'Season 1',
        absoluteEpisode: 25,
        titles: ['JUJUTSU KAISEN'],
        year: 2020,
      }),
      fetchImpl,
    );

    expect(bootstrapCalls(calls)).toContain(
      'https://anipm.pk/api/anime/playback-bootstrap/settlar/jujutsu-kaisen-2nd-season?ep=1&lang=sub&core=0',
    );
  });

  it('resolves anime movies through the same catalog entry', async () => {
    const { calls, fetchImpl } = createFetch();
    const stream = await resolveSettlarStream(
      request({
        tmdbId: 378064,
        mediaType: 'movie',
        titles: ['A Silent Voice'],
        year: 2016,
      }),
      fetchImpl,
    );

    expect(stream.lane).toBe('sub');
    expect(bootstrapCalls(calls)).toContain(
      'https://anipm.pk/api/anime/playback-bootstrap/settlar/a-silent-voice-60-lnnuft?ep=1&lang=sub&core=0',
    );
  });

  it('rejects an unknown lane before making a request', async () => {
    const { calls, fetchImpl } = createFetch();
    await expect(
      resolveSettlarStream(
        request({ tmdbId: 34121, season: 1, episode: 1, titles: ['Baccano!'], lane: 'hindi' }),
        fetchImpl,
      ),
    ).rejects.toBeInstanceOf(SettlarResolveError);
    expect(calls).toEqual([]);
  });

  it('fails when no catalog entry matches the title', async () => {
    const { calls, fetchImpl } = createFetch();
    await expect(
      resolveSettlarStream(
        request({ tmdbId: 1, season: 1, episode: 1, titles: ['Nothing Matches This'] }),
        fetchImpl,
      ),
    ).rejects.toBeInstanceOf(SettlarResolveError);
    expect(calls.every((call) => call.includes('/api/anime/search'))).toBe(true);
  });
});
