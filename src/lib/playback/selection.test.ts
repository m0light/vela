import { describe, expect, it } from 'vitest';
import type { LaneCandidate, LaneMeasurement, Rendition, SelectionInput } from './selection';
import { selectLanes } from './selection';

/** The measured vidnest.fun rung: a 3.3 Mb/s encode sold as 4K. */
const FAKE_4K_BITRATE = 3_330_000;
const REAL_4K_BITRATE = 16_000_000;

function lane(key: string, overrides: Partial<LaneCandidate> = {}): LaneCandidate {
  const [provider = key, name = key] = key.split(':');
  return {
    key,
    provider,
    lane: name,
    label: key,
    audio: overrides.audio ?? 'original',
    has4k: overrides.has4k,
    mediaTypes: overrides.mediaTypes,
    preferredFor: overrides.preferredFor,
  };
}

function rung(height: number, bitrate: number): Rendition {
  return { width: Math.round((height * 16) / 9), height, bitrate, fps: 24 };
}

function measured(renditions: readonly Rendition[], throughput = 100_000_000): LaneMeasurement {
  return { renditions, throughput, measuredAt: 0 };
}

function input(
  overrides: Partial<SelectionInput> & { candidates: readonly LaneCandidate[] },
): SelectionInput {
  return {
    mediaType: overrides.mediaType ?? 'movie',
    kind: overrides.kind ?? 'movie',
    audio: overrides.audio ?? 'original',
    targetHeight: overrides.targetHeight ?? 0,
    candidates: overrides.candidates,
    measurements: overrides.measurements,
    history: overrides.history,
    currentKey: overrides.currentKey,
    policy: overrides.policy,
    now: overrides.now,
  };
}

describe('selectLanes', () => {
  it('trusts a declared 4K rung even when its measured bitrate looks thin', () => {
    const result = selectLanes(
      input({
        candidates: [lane('vidnest:miami', { has4k: true })],
        measurements: { 'vidnest:miami': measured([rung(2160, FAKE_4K_BITRATE)]) },
      }),
    );

    expect(result.ranked[0]?.deliveredHeight).toBe(2160);
    expect(result.reason).toBe('verified-quality');
  });

  it('lets a real 4K ladder win on measured bytes', () => {
    const result = selectLanes(
      input({
        candidates: [lane('vidy:miami', { has4k: true }), lane('vidy:nashville')],
        measurements: {
          'vidy:miami': measured([rung(2160, REAL_4K_BITRATE), rung(1080, 8_000_000)], 120_000_000),
          'vidy:nashville': measured([rung(1080, 5_500_000)]),
        },
      }),
    );

    expect(result.ranked[0]?.candidate.key).toBe('vidy:miami');
    expect(result.ranked[0]?.deliveredHeight).toBe(2160);
    expect(result.reason).toBe('verified-quality');
  });

  it('serves the requested rung instead of a higher one the lane also lists', () => {
    const result = selectLanes(
      input({
        targetHeight: 1080,
        candidates: [lane('a:4k', { has4k: true }), lane('b:denser')],
        measurements: {
          'a:4k': measured([rung(2160, FAKE_4K_BITRATE), rung(1080, FAKE_4K_BITRATE)]),
          'b:denser': measured([rung(1080, 5_500_000)]),
        },
      }),
    );

    expect(result.ranked[0]?.candidate.key).toBe('b:denser');
    const high = result.ranked.find((entry) => entry.candidate.key === 'a:4k');
    expect(high?.deliveredHeight).toBe(1080);
  });

  it('drops to the nearest rung below when the requested one is missing', () => {
    const result = selectLanes(
      input({
        targetHeight: 1080,
        candidates: [lane('a:no-1080')],
        measurements: {
          'a:no-1080': measured([rung(2160, REAL_4K_BITRATE), rung(720, 2_800_000)]),
        },
      }),
    );

    expect(result.ranked[0]?.deliveredHeight).toBe(720);
    expect(result.meetsTarget).toBe(false);
    expect(result.reason).toBe('reduced-quality');
    expect(result.ranked[0]?.reasons).toContain('reduced-quality');
  });

  it('prefers a lower rung over a lane that overshoots the request', () => {
    const result = selectLanes(
      input({
        targetHeight: 1080,
        candidates: [lane('a:below'), lane('b:only-4k', { has4k: true })],
        measurements: {
          'a:below': measured([rung(720, 2_800_000)]),
          'b:only-4k': measured([rung(2160, REAL_4K_BITRATE)], 120_000_000),
        },
      }),
    );

    expect(result.ranked[0]?.candidate.key).toBe('a:below');
    const overshoot = result.ranked.find((entry) => entry.candidate.key === 'b:only-4k');
    expect(overshoot?.deliveredHeight).toBe(2160);
    expect(overshoot?.reasons).toContain('above-target');
  });

  it('uses a higher rung only when nothing reaches the request', () => {
    const result = selectLanes(
      input({
        targetHeight: 480,
        candidates: [lane('a:720-only')],
        measurements: { 'a:720-only': measured([rung(720, 2_800_000)]) },
      }),
    );

    expect(result.ranked[0]?.deliveredHeight).toBe(720);
    expect(result.meetsTarget).toBe(true);
    expect(result.reason).toBe('above-target');
  });

  it('does not demote a lane whose measured throughput looks too low', () => {
    const result = selectLanes(
      input({
        targetHeight: 720,
        candidates: [lane('a:slow'), lane('b:fast')],
        measurements: {
          'a:slow': measured([rung(1080, 8_000_000), rung(720, 2_800_000)], 3_000_000),
          'b:fast': measured([rung(720, 2_800_000)], 50_000_000),
        },
      }),
    );

    expect(result.ranked[0]?.candidate.key).toBe('a:slow');
    expect(result.ranked[0]?.reasons).not.toContain('unmeasured');
  });

  it('does not let an unmeasured 4K claim outrank a measured lane', () => {
    const result = selectLanes(
      input({
        candidates: [lane('vidy:miami', { has4k: true }), lane('vidnest:reno')],
        measurements: { 'vidnest:reno': measured([rung(720, 2_800_000)]) },
      }),
    );

    expect(result.ranked[0]?.candidate.key).toBe('vidnest:reno');
  });

  it('drops lanes with the wrong audio track', () => {
    const result = selectLanes(
      input({
        candidates: [lane('vidy:munich', { audio: 'german' }), lane('vidy:miami')],
      }),
    );

    expect(result.excluded).toEqual([{ key: 'vidy:munich', reason: 'audio-mismatch' }]);
    expect(result.ranked.map((entry) => entry.candidate.key)).toEqual(['vidy:miami']);
  });

  it('drops lanes that do not serve the media type', () => {
    const result = selectLanes(
      input({
        candidates: [lane('vidnest:tv-only', { mediaTypes: ['tv'] }), lane('vidnest:any')],
      }),
    );

    expect(result.excluded).toEqual([{ key: 'vidnest:tv-only', reason: 'unsupported-media' }]);
  });

  it('keeps the current lane for a one-tier gain', () => {
    const result = selectLanes(
      input({
        candidates: [lane('best:1440'), lane('current:1080')],
        measurements: {
          'best:1440': measured([rung(1440, 8_000_000)]),
          'current:1080': measured([rung(1080, 5_500_000)]),
        },
        currentKey: 'current:1080',
      }),
    );

    expect(result.ranked[0]?.candidate.key).toBe('current:1080');
    expect(result.ranked[0]?.reasons).toContain('stickiness');
  });

  it('switches the current lane for a two-tier gain', () => {
    const result = selectLanes(
      input({
        candidates: [lane('best:2160'), lane('current:1080')],
        measurements: {
          'best:2160': measured([rung(2160, REAL_4K_BITRATE)], 120_000_000),
          'current:1080': measured([rung(1080, 5_500_000)]),
        },
        currentKey: 'current:1080',
      }),
    );

    expect(result.ranked[0]?.candidate.key).toBe('best:2160');
  });

  it('breaks a quality tie on reliability', () => {
    const result = selectLanes(
      input({
        targetHeight: 1080,
        candidates: [lane('a:steady'), lane('b:shaky')],
        measurements: {
          'a:steady': measured([rung(1080, 5_500_000)]),
          'b:shaky': measured([rung(1080, 5_500_000)]),
        },
        history: {
          'a:steady': { successes: 10, failures: 0 },
          'b:shaky': { successes: 3, failures: 2 },
        },
      }),
    );

    expect(result.ranked[0]?.candidate.key).toBe('a:steady');
  });

  it('demotes a lane whose record is worse than chance', () => {
    const result = selectLanes(
      input({
        candidates: [lane('a:flaky', { has4k: true }), lane('b:stable')],
        measurements: {
          'a:flaky': measured([rung(2160, REAL_4K_BITRATE)], 120_000_000),
          'b:stable': measured([rung(720, 2_800_000)]),
        },
        history: { 'a:flaky': { successes: 1, failures: 6 } },
      }),
    );

    expect(result.ranked[0]?.candidate.key).toBe('b:stable');
    expect(result.ranked[1]?.reasons).toContain('unreliable');
  });

  it('forgets a failure once the cooldown has passed', () => {
    const failedAt = 1_700_000_000_000;
    const base = {
      candidates: [lane('a:4k', { has4k: true }), lane('b:720')],
      measurements: {
        'a:4k': measured([rung(2160, REAL_4K_BITRATE)], 120_000_000),
        'b:720': measured([rung(720, 2_800_000)]),
      },
      history: { 'a:4k': { successes: 5, failures: 1, lastFailureAt: failedAt } },
    };

    const cooling = selectLanes(input({ ...base, now: failedAt + 60_000 }));
    expect(cooling.ranked[0]?.candidate.key).toBe('b:720');

    const recovered = selectLanes(input({ ...base, now: failedAt + 3_600_000 }));
    expect(recovered.ranked[0]?.candidate.key).toBe('a:4k');
  });

  it('prefers a lane suited to the media kind when quality ties', () => {
    const result = selectLanes(
      input({
        kind: 'anime',
        mediaType: 'tv',
        targetHeight: 1080,
        candidates: [lane('z:anime', { preferredFor: ['anime'] }), lane('a:general')],
        measurements: {
          'z:anime': measured([rung(1080, 5_500_000)]),
          'a:general': measured([rung(1080, 5_500_000)]),
        },
      }),
    );

    expect(result.ranked[0]?.candidate.key).toBe('z:anime');
  });

  it('is deterministic when every signal ties', () => {
    const result = selectLanes(
      input({
        targetHeight: 1080,
        candidates: [lane('b:one'), lane('a:two')],
        measurements: {
          'b:one': measured([rung(1080, 5_500_000)]),
          'a:two': measured([rung(1080, 5_500_000)]),
        },
      }),
    );

    expect(result.ranked.map((entry) => entry.candidate.key)).toEqual(['a:two', 'b:one']);
  });

  it('keeps a low-bitrate 1080p rung at 1080p', () => {
    const result = selectLanes(
      input({
        targetHeight: 1080,
        candidates: [lane('a:lean')],
        measurements: { 'a:lean': measured([rung(1080, 2_200_000)]) },
      }),
    );

    expect(result.ranked[0]?.deliveredHeight).toBe(1080);
    expect(result.reason).toBe('verified-quality');
  });

  it('does not let stickiness keep a lane that overshoots the target', () => {
    const result = selectLanes(
      input({
        targetHeight: 1080,
        candidates: [lane('a:1080'), lane('b:only-4k')],
        measurements: {
          'a:1080': measured([rung(1080, 5_500_000)]),
          'b:only-4k': measured([rung(2160, REAL_4K_BITRATE)], 120_000_000),
        },
        currentKey: 'b:only-4k',
      }),
    );

    expect(result.ranked[0]?.candidate.key).toBe('a:1080');
  });

  it('reports a thin-bitrate pick as verified quality', () => {
    const result = selectLanes(
      input({
        candidates: [lane('a:slow')],
        measurements: { 'a:slow': measured([rung(1080, 8_000_000)], 1_000_000) },
      }),
    );

    expect(result.reason).toBe('verified-quality');
    expect(result.ranked[0]?.deliveredHeight).toBe(1080);
  });

  it('reports no candidate when the lane list is empty', () => {
    const result = selectLanes(input({ candidates: [] }));

    expect(result.ranked).toEqual([]);
    expect(result.reason).toBe('no-candidate');
    expect(result.meetsTarget).toBe(false);
  });
});
