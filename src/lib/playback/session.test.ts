import { describe, expect, it, vi } from 'vitest';
import type { NativeProvider } from './providers';
import type { PlaybackRequest } from './request';
import { createLaneMemory, planLanes, PlaybackSession, type Clock } from './session';
import type { NativeStream } from './types';

const REQUEST: PlaybackRequest = {
  tmdbId: 1,
  mediaType: 'tv',
  season: 1,
  episode: 1,
  titles: ['Vinland Saga'],
  year: '2019',
  imdbId: null,
  runtimeMinutes: 24,
};

const OPTIONS = { targetHeight: 1080, preferredProvider: null };

function streamFor(lane: string | null): NativeStream {
  return {
    url: `https://cdn.test/${lane ?? 'auto'}/master.m3u8`,
    sources: [],
    thumbnail: null,
    lane,
  };
}

function fakeProvider(
  id: string,
  lanes: readonly string[],
  resolve: NativeProvider['resolve'],
): NativeProvider {
  return {
    id,
    servers: lanes.map((lane) => ({
      id: lane,
      name: lane,
      audio: 'original' as const,
    })),
    resolve,
  };
}

function manualClock(): { clock: Clock; advance: (ms: number) => Promise<void> } {
  let now = 0;
  let nextId = 1;
  const timers = new Map<number, { at: number; run: () => void }>();

  return {
    clock: {
      now: () => now,
      setTimeout: (run, ms) => {
        const id = nextId++;
        timers.set(id, { at: now + ms, run });
        return id;
      },
      clearTimeout: (handle) => {
        timers.delete(handle as number);
      },
    },
    async advance(ms: number) {
      now += ms;
      for (const [id, timer] of [...timers]) {
        if (timer.at <= now) {
          timers.delete(id);
          timer.run();
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 0));
    },
  };
}

describe('planLanes', () => {
  it('interleaves providers breadth-first', () => {
    const providers = {
      'one.test': fakeProvider('one.test', ['a', 'b'], async () => streamFor('a')),
      'two.test': fakeProvider('two.test', ['x'], async () => streamFor('x')),
    };

    const plan = planLanes({
      request: REQUEST,
      providers,
      targetHeight: 1080,
      preferredProvider: null,
      history: {},
      measurements: {},
      now: 0,
    });

    expect(plan.map((candidate) => candidate.key)).toEqual([
      'one.test:a',
      'two.test:x',
      'one.test:b',
    ]);
  });

  it('moves a pinned lane to the front of its provider group', () => {
    const providers = {
      'one.test': fakeProvider('one.test', ['a', 'b', 'c'], async () => streamFor('a')),
      'two.test': fakeProvider('two.test', ['x'], async () => streamFor('x')),
    };

    const plan = planLanes({
      request: REQUEST,
      providers,
      targetHeight: 1080,
      preferredProvider: null,
      lanePreferences: { 'one.test': 'c' },
      history: {},
      measurements: {},
      now: 0,
    });

    expect(plan[0]?.key).toBe('one.test:c');
    expect(plan[1]?.key).toBe('two.test:x');
    expect(plan[2]?.key).toBe('one.test:a');
  });

  it('moves a pinned provider ahead of the plan', () => {
    const providers = {
      'one.test': fakeProvider('one.test', ['a'], async () => streamFor('a')),
      'two.test': fakeProvider('two.test', ['x'], async () => streamFor('x')),
    };

    const plan = planLanes({
      request: REQUEST,
      providers,
      targetHeight: 1080,
      preferredProvider: 'two.test',
      history: {},
      measurements: {},
      now: 0,
    });

    expect(plan.map((candidate) => candidate.key)).toEqual(['two.test:x', 'one.test:a']);
  });

  it('restricts an anime series to anime-first providers', () => {
    const providers = {
      'vidy.st': fakeProvider('vidy.st', ['a'], async () => streamFor('a')),
      'megaplay.buzz': fakeProvider('megaplay.buzz', ['sub'], async () => streamFor('sub')),
    };

    const plan = planLanes({
      request: { ...REQUEST, anime: true },
      providers,
      targetHeight: 1080,
      preferredProvider: null,
      history: {},
      measurements: {},
      now: 0,
    });

    expect(plan.map((candidate) => candidate.key)).toEqual(['megaplay.buzz:sub']);
  });
});

describe('PlaybackSession', () => {
  it('resolves the best lane and records the success', async () => {
    const setReferer = vi.fn(async () => undefined);
    const lanes: Array<string | null | undefined> = [];
    const providers = {
      'one.test': fakeProvider('one.test', ['a', 'b'], async (request) => {
        lanes.push(request.lane);
        return streamFor(request.lane ?? null);
      }),
    };
    const memory = createLaneMemory();
    const session = new PlaybackSession({
      providers,
      setReferer,
      measure: null,
      memory,
    });

    await session.play(REQUEST, OPTIONS);

    expect(session.getSnapshot()).toMatchObject({
      phase: 'playing',
      stream: { lane: 'a' },
      lane: { key: 'one.test:a' },
    });
    expect(lanes[0]).toBe('a');
    expect(setReferer).toHaveBeenCalledWith('one.test');
    expect(memory.history()['one.test:a']).toMatchObject({ successes: 1, failures: 0 });
  });

  it('falls through a failed lane and remembers the failure for the next episode', async () => {
    const resolve = vi.fn(async (request: { lane?: string | null | undefined }) => {
      if (request.lane === 'a') throw new Error('lane a is dead');
      return streamFor(request.lane ?? null);
    });
    const providers = {
      'one.test': fakeProvider('one.test', ['a', 'b'], resolve),
    };
    const memory = createLaneMemory();
    const session = new PlaybackSession({
      providers,
      setReferer: vi.fn(async () => undefined),
      measure: null,
      memory,
    });

    await session.play(REQUEST, OPTIONS);
    expect(session.getSnapshot().lane?.key).toBe('one.test:b');
    expect(memory.history()['one.test:a']).toMatchObject({ failures: 1 });

    await session.play({ ...REQUEST, episode: 2 }, OPTIONS);
    expect(session.getSnapshot().lane?.key).toBe('one.test:b');
    expect(resolve.mock.calls.at(-1)?.[0].lane).toBe('b');
  });

  it('measures the resolved stream and stores it under the lane key', async () => {
    const measurement = {
      renditions: [{ width: 1920, height: 1080, bitrate: 5_000_000 }],
      throughput: 20_000_000,
      measuredAt: 1,
    };
    const measure = vi.fn(
      async (_stream: NativeStream, _options: { signal: AbortSignal; targetHeight: number }) =>
        measurement,
    );
    const memory = createLaneMemory();
    const session = new PlaybackSession({
      providers: {
        'one.test': fakeProvider('one.test', ['a'], async () => streamFor('a')),
      },
      setReferer: vi.fn(async () => undefined),
      measure,
      memory,
      measureDelayMs: 0,
    });

    await session.play(REQUEST, OPTIONS);

    await vi.waitFor(() => expect(measure).toHaveBeenCalledTimes(1));
    expect(measure.mock.calls[0]?.[1]).toMatchObject({ targetHeight: 1080 });
    await vi.waitFor(() => expect(memory.measurements()['one.test:a']).toEqual(measurement));
  });

  it('lets playback settle before downloading the lane probe', async () => {
    const { clock, advance } = manualClock();
    const measure = vi.fn(async () => ({
      renditions: [{ width: 1920, height: 1080, bitrate: 5_000_000 }],
      throughput: 20_000_000,
      measuredAt: 1,
    }));
    const session = new PlaybackSession({
      providers: {
        'one.test': fakeProvider('one.test', ['a'], async () => streamFor('a')),
      },
      setReferer: vi.fn(async () => undefined),
      measure,
      clock,
      measureDelayMs: 10_000,
    });

    await session.play(REQUEST, OPTIONS);
    expect(measure).not.toHaveBeenCalled();

    await advance(9_999);
    expect(measure).not.toHaveBeenCalled();

    await advance(1);
    expect(measure).toHaveBeenCalledTimes(1);
  });

  it('drops a delayed lane probe when playback stops', async () => {
    const { clock, advance } = manualClock();
    const measure = vi.fn(async () => ({
      renditions: [],
      throughput: 0,
      measuredAt: 0,
    }));
    const session = new PlaybackSession({
      providers: {
        'one.test': fakeProvider('one.test', ['a'], async () => streamFor('a')),
      },
      setReferer: vi.fn(async () => undefined),
      measure,
      clock,
      measureDelayMs: 10_000,
    });

    await session.play(REQUEST, OPTIONS);
    session.cancel();
    await advance(20_000);

    expect(measure).not.toHaveBeenCalled();
  });

  it('skips measurement for non-HLS streams', async () => {
    const measure = vi.fn(async () => ({
      renditions: [],
      throughput: 0,
      measuredAt: 0,
    }));
    const session = new PlaybackSession({
      providers: {
        'one.test': fakeProvider('one.test', ['a'], async () => {
          const stream: NativeStream = { ...streamFor('a'), format: 'dash' };
          return stream;
        }),
      },
      setReferer: vi.fn(async () => undefined),
      measure,
    });

    await session.play(REQUEST, OPTIONS);

    expect(session.getSnapshot().phase).toBe('playing');
    expect(measure).not.toHaveBeenCalled();
  });

  it('cancels an in-flight resolve and returns to idle', async () => {
    const session = new PlaybackSession({
      providers: {
        'one.test': fakeProvider(
          'one.test',
          ['a'],
          (request) =>
            new Promise((_resolve, reject) => {
              request.signal?.addEventListener('abort', () => reject(new Error('aborted')), {
                once: true,
              });
            }),
        ),
      },
      setReferer: vi.fn(async () => undefined),
      measure: null,
    });

    const playing = session.play(REQUEST, OPTIONS);
    session.cancel();
    await playing;

    expect(session.getSnapshot()).toMatchObject({ phase: 'idle', stream: null });
  });

  it('clears the referer if cancelled while setting it', async () => {
    let release: (() => void) | undefined;
    const setReferer = vi.fn((server: string | null) => {
      if (server === 'one.test') {
        return new Promise<void>((resolve) => {
          release = resolve;
        });
      }
      return Promise.resolve();
    });
    const session = new PlaybackSession({
      providers: {
        'one.test': fakeProvider('one.test', ['a'], async () => streamFor('a')),
      },
      setReferer,
      measure: null,
    });

    const playing = session.play(REQUEST, OPTIONS);
    session.cancel();
    release?.();
    await playing;

    expect(setReferer.mock.calls.at(-1)?.[0]).toBeNull();
  });

  it('tries the next lane after a fatal playback error', async () => {
    const memory = createLaneMemory();
    const session = new PlaybackSession({
      providers: {
        'one.test': fakeProvider('one.test', ['a', 'b'], async (request) =>
          streamFor(request.lane ?? null),
        ),
      },
      setReferer: vi.fn(async () => undefined),
      measure: null,
      memory,
    });

    await session.play(REQUEST, OPTIONS);
    expect(session.getSnapshot().lane?.key).toBe('one.test:a');

    session.reportFatal();

    await vi.waitFor(() => expect(session.getSnapshot().lane?.key).toBe('one.test:b'));
    expect(memory.history()['one.test:a']).toMatchObject({ failures: 1 });
    expect(session.getSnapshot().phase).toBe('playing');
  });

  it('reports unsupported when the shell cannot set a referer', async () => {
    const session = new PlaybackSession({
      providers: {
        'one.test': fakeProvider('one.test', ['a'], async () => streamFor('a')),
      },
      measure: null,
    });

    await session.play(REQUEST, OPTIONS);

    expect(session.getSnapshot()).toMatchObject({
      phase: 'fallback',
      fallbackReason: 'unsupported',
    });
  });

  it('times out a stalled lane and falls back when the budget runs out', async () => {
    const { clock, advance } = manualClock();
    const memory = createLaneMemory();
    const session = new PlaybackSession({
      providers: {
        'one.test': fakeProvider(
          'one.test',
          ['a', 'b'],
          (request) =>
            new Promise((_resolve, reject) => {
              request.signal?.addEventListener('abort', () => reject(new Error('aborted')), {
                once: true,
              });
            }),
        ),
      },
      setReferer: vi.fn(async () => undefined),
      measure: null,
      memory,
      clock,
      attemptTimeoutMs: 10,
      budgetMs: 100,
    });

    const playing = session.play(REQUEST, OPTIONS);
    for (let index = 0; index < 5; index += 1) await advance(10);
    await playing;

    expect(session.getSnapshot()).toMatchObject({
      phase: 'fallback',
      fallbackReason: 'failed',
    });
    expect(memory.history()['one.test:a']).toMatchObject({ failures: 1 });
    expect(memory.history()['one.test:b']).toMatchObject({ failures: 1 });
  });
});
