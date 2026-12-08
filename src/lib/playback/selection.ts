import type { MediaType } from '@/lib/types';
import type { NativeServerAudio } from './types';

/**
 * Orders the lanes the native player may start from.
 *
 * The user owns quality; this module owns the server. Given the height the user
 * asked for, it ranks lanes by the quality they declare and switches when the
 * current lane fails. Callers apply the returned height to the player.
 *
 * The declared resolution is authoritative: a server that advertises a rung as
 * 2160p competes as 4K even when its measured bitrate looks thin. Measurement
 * still separates lanes that claim the same height, and reliability or a recent
 * failure still demotes a lane, but a slow link never hides the better rendition.
 *
 * The function is pure: callers supply measurements and history, and the result
 * carries reason codes rather than sentences so the UI can explain the pick
 * through `src/lib/strings.ts`.
 */

export type MediaKind = 'movie' | 'tv' | 'anime';

/** One lane the player could start from, independent of whether it resolves. */
export interface LaneCandidate {
  /** Stable identity; `${provider}:${lane}` by convention. */
  key: string;
  provider: string;
  lane: string;
  label: string;
  audio: NativeServerAudio;
  /** Declared 4K capability. Used only to order probes, never to rank. */
  has4k?: boolean | undefined;
  /**
   * Static ordering hint from the provider registry; lower wins. Learned
   * reliability still outranks it, so a lane that keeps failing falls behind.
   */
  priority?: number | undefined;
  /** Media kinds this lane is known to serve; omitted means every kind. */
  mediaTypes?: readonly MediaType[] | undefined;
  /** Kinds this lane is a natural first choice for; biases near-ties only. */
  preferredFor?: readonly MediaKind[] | undefined;
}

/** One variant in a lane's ladder, measured from a real segment. */
export interface Rendition {
  width: number;
  height: number;
  /** Measured bits per second of a segment at this rung. */
  bitrate: number;
  fps?: number | undefined;
}

/**
 * What a lane's ladder actually delivers. `bitrate` per rung is measured from
 * segments, not read from the manifest, because manifests overclaim.
 */
export interface LaneMeasurement {
  renditions: readonly Rendition[];
  /** Measured download throughput in bits per second; recorded but not ranked. */
  throughput: number;
  /** Epoch ms; exposed for cache expiry even though ranking ignores it. */
  measuredAt: number;
}

/** Outcomes for one lane. Counts are lifetime totals; only the last failure ages. */
export interface LaneHistory {
  successes: number;
  failures: number;
  lastFailureAt?: number | undefined;
}

export interface SelectionPolicy {
  /** Quality tiers a sticking lane may give up to stay put. */
  stickinessTiers: number;
  /** How long a failure keeps a lane demoted. */
  failureCooldownMs: number;
  /** Reliability below this value demotes a lane once it has enough attempts. */
  minReliability: number;
  /** Attempts required before reliability is allowed to demote a lane. */
  minAttemptsForReliability: number;
}

export type SelectionReason =
  | 'verified-quality'
  | 'reduced-quality'
  | 'above-target'
  | 'unmeasured'
  | 'unreliable'
  | 'recent-failure'
  | 'stickiness'
  | 'no-candidate';

export type ExclusionReason = 'audio-mismatch' | 'unsupported-media';

export interface RankedLane {
  candidate: LaneCandidate;
  /** Height the lane declared for the served rung; null if unmeasured. */
  deliveredHeight: number | null;
  /** Measured bits per second of the served rung; null if unmeasured. */
  bitrate: number | null;
  /** Laplace-smoothed success rate in [0, 1]. */
  reliability: number;
  reasons: readonly SelectionReason[];
}

export interface ExcludedLane {
  key: string;
  reason: ExclusionReason;
}

export interface SelectionInput {
  mediaType: MediaType;
  kind: MediaKind;
  /** Audio track the user wants; lanes with another track are dropped. */
  audio: NativeServerAudio;
  /**
   * Height the user asked for. The nearest rung at or below it is served; a
   * higher rung is used only when no lane offers anything at or below. `0`
   * means "Auto": the highest rung any lane declares.
   */
  targetHeight: number;
  candidates: readonly LaneCandidate[];
  measurements?: Readonly<Record<string, LaneMeasurement>> | undefined;
  history?: Readonly<Record<string, LaneHistory>> | undefined;
  /** Lane already playing; kept when the quality gain is small. */
  currentKey?: string | null | undefined;
  policy?: Partial<SelectionPolicy> | undefined;
  now?: number | undefined;
}

export interface SelectionResult {
  ranked: readonly RankedLane[];
  excluded: readonly ExcludedLane[];
  /** False when the best lane could not serve `targetHeight`. */
  meetsTarget: boolean;
  /** Primary reason for the pick. */
  reason: SelectionReason;
}

export const DEFAULT_POLICY: SelectionPolicy = {
  stickinessTiers: 1,
  failureCooldownMs: 10 * 60_000,
  minReliability: 0.5,
  minAttemptsForReliability: 3,
};

/** Heights a provider may claim, best first. */
const STANDARD_HEIGHTS: readonly number[] = [2160, 1440, 1080, 720, 480, 360, 240];

/** Bands sort before quality, so a measured lane always beats an unknown one. */
const BAND_VERIFIED = 0;
const BAND_UNKNOWN = 1;
const BAND_COOLING = 2;

/** A rung ready to compare. */
interface EvaluatedRung {
  height: number;
  bitrate: number;
}

interface ServedRung extends EvaluatedRung {
  aboveTarget: boolean;
}

interface ScoredLane {
  candidate: LaneCandidate;
  height: number | null;
  bitrate: number | null;
  aboveTarget: boolean;
  reliability: number;
  preferred: boolean;
  band: number;
  reasons: SelectionReason[];
}

function resolvePolicy(overrides: Partial<SelectionPolicy> | undefined): SelectionPolicy {
  return {
    stickinessTiers: overrides?.stickinessTiers ?? DEFAULT_POLICY.stickinessTiers,
    failureCooldownMs: overrides?.failureCooldownMs ?? DEFAULT_POLICY.failureCooldownMs,
    minReliability: overrides?.minReliability ?? DEFAULT_POLICY.minReliability,
    minAttemptsForReliability:
      overrides?.minAttemptsForReliability ?? DEFAULT_POLICY.minAttemptsForReliability,
  };
}

function usableRendition(rendition: Rendition): boolean {
  return (
    Number.isFinite(rendition.bitrate) &&
    rendition.bitrate > 0 &&
    rendition.width > 0 &&
    rendition.height > 0
  );
}

function higher(a: EvaluatedRung, b: EvaluatedRung): EvaluatedRung {
  if (a.height !== b.height) return a.height > b.height ? a : b;
  return a.bitrate >= b.bitrate ? a : b;
}

function lower(a: EvaluatedRung, b: EvaluatedRung): EvaluatedRung {
  if (a.height !== b.height) return a.height < b.height ? a : b;
  return a.bitrate >= b.bitrate ? a : b;
}

/**
 * Picks the rung the player should start on. At or below the target wins; the
 * closest rung below is preferred over anything above, and a higher rung is
 * used only when the lane has nothing at or below the target.
 */
function serveRung(
  renditions: readonly Rendition[],
  targetHeight: number,
): ServedRung | null {
  const evaluated: EvaluatedRung[] = renditions.filter(usableRendition).map((rung) => ({
    height: rung.height,
    bitrate: rung.bitrate,
  }));
  const best = evaluated.reduce<EvaluatedRung | null>(
    (winner, rung) => (winner === null ? rung : higher(winner, rung)),
    null,
  );
  if (!best) return null;
  if (targetHeight <= 0) return { ...best, aboveTarget: false };

  const atOrBelow = evaluated
    .filter((rung) => rung.height <= targetHeight)
    .reduce<EvaluatedRung | null>(
      (winner, rung) => (winner === null ? rung : higher(winner, rung)),
      null,
    );
  if (atOrBelow) return { ...atOrBelow, aboveTarget: false };

  const lowest = evaluated.reduce<EvaluatedRung | null>(
    (winner, rung) => (winner === null ? rung : lower(winner, rung)),
    null,
  );
  return lowest ? { ...lowest, aboveTarget: true } : null;
}

function smoothedReliability(stats: LaneHistory | undefined): number {
  const successes = stats?.successes ?? 0;
  const failures = stats?.failures ?? 0;
  return (successes + 1) / (successes + failures + 2);
}

function isCooling(stats: LaneHistory | undefined, now: number, policy: SelectionPolicy): boolean {
  return stats?.lastFailureAt !== undefined && now - stats.lastFailureAt < policy.failureCooldownMs;
}

/** Index in the standard ladder; lower is better. -1 for a non-standard height. */
function tierPosition(height: number | null): number {
  return height === null ? -1 : STANDARD_HEIGHTS.indexOf(height);
}

function compareLanes(a: ScoredLane, b: ScoredLane): number {
  if (a.band !== b.band) return a.band - b.band;
  // "Nearest below": a lane that stays at or under the requested height beats
  // one that overshoots it, even when the overshoot is technically sharper.
  if (a.aboveTarget !== b.aboveTarget) return a.aboveTarget ? 1 : -1;
  if (a.height !== b.height) return (b.height ?? -1) - (a.height ?? -1);
  if (a.bitrate !== b.bitrate) return (b.bitrate ?? -1) - (a.bitrate ?? -1);
  if (a.preferred !== b.preferred) return a.preferred ? -1 : 1;
  if (a.reliability !== b.reliability) return b.reliability - a.reliability;
  const aPriority = a.candidate.priority ?? Number.MAX_SAFE_INTEGER;
  const bPriority = b.candidate.priority ?? Number.MAX_SAFE_INTEGER;
  if (aPriority !== bPriority) return aPriority - bPriority;
  if (a.candidate.key === b.candidate.key) return 0;
  return a.candidate.key < b.candidate.key ? -1 : 1;
}

/**
 * Keeps the lane already playing unless the ladder offers a real upgrade. A
 * switch costs the user their place in the episode, so a one-tier gain is not
 * worth it; a two-tier gain is.
 */
function applyStickiness(
  ranked: ScoredLane[],
  currentKey: string | null | undefined,
  policy: SelectionPolicy,
): void {
  if (!currentKey) return;
  const index = ranked.findIndex((lane) => lane.candidate.key === currentKey);
  if (index <= 0) return;

  const current = ranked[index];
  const best = ranked[0];
  if (!current || !best) return;
  if (current.band !== BAND_VERIFIED) return;
  // A lane that overshoots the target is a fallback, not a sticky choice.
  if (current.aboveTarget !== best.aboveTarget) return;

  const currentTier = tierPosition(current.height);
  const bestTier = tierPosition(best.height);
  if (currentTier < 0 || bestTier < 0) return;
  if (currentTier - bestTier > policy.stickinessTiers) return;

  ranked.splice(index, 1);
  ranked.unshift(current);
  current.reasons.push('stickiness');
}

export function selectLanes(input: SelectionInput): SelectionResult {
  const policy = resolvePolicy(input.policy);
  const now = input.now ?? Date.now();
  const measurements = input.measurements ?? {};
  const history = input.history ?? {};
  const scored: ScoredLane[] = [];
  const excluded: ExcludedLane[] = [];

  for (const candidate of input.candidates) {
    if (candidate.audio !== input.audio) {
      excluded.push({ key: candidate.key, reason: 'audio-mismatch' });
      continue;
    }
    if (candidate.mediaTypes && !candidate.mediaTypes.includes(input.mediaType)) {
      excluded.push({ key: candidate.key, reason: 'unsupported-media' });
      continue;
    }

    const stats = history[candidate.key];
    const measurement = measurements[candidate.key];
    const reasons: SelectionReason[] = [];
    let served: ServedRung | null = null;

    if (measurement) {
      served = serveRung(measurement.renditions, input.targetHeight);
    }

    let band = BAND_UNKNOWN;
    if (served) {
      if (served.aboveTarget) reasons.push('above-target');
      band = BAND_VERIFIED;
    } else {
      reasons.push('unmeasured');
    }

    const attempts = (stats?.successes ?? 0) + (stats?.failures ?? 0);
    const reliability = smoothedReliability(stats);
    if (
      attempts >= policy.minAttemptsForReliability &&
      reliability < policy.minReliability &&
      band < BAND_COOLING
    ) {
      band = BAND_COOLING;
      reasons.push('unreliable');
    }

    if (isCooling(stats, now, policy)) {
      if (band < BAND_COOLING) band = BAND_COOLING;
      reasons.push('recent-failure');
    }

    scored.push({
      candidate,
      height: served?.height ?? null,
      bitrate: served?.bitrate ?? null,
      aboveTarget: served?.aboveTarget ?? false,
      reliability,
      preferred: candidate.preferredFor?.includes(input.kind) ?? false,
      band,
      reasons,
    });
  }

  scored.sort(compareLanes);
  applyStickiness(scored, input.currentKey, policy);

  const top = scored[0];
  const meetsTarget =
    top !== undefined && (input.targetHeight <= 0 || (top.height ?? 0) >= input.targetHeight);
  const reason = explain(top, meetsTarget);

  if (top && !meetsTarget && top.height !== null) top.reasons.push('reduced-quality');

  return {
    ranked: scored.map((lane) => ({
      candidate: lane.candidate,
      deliveredHeight: lane.height,
      bitrate: lane.bitrate,
      reliability: lane.reliability,
      reasons: lane.reasons,
    })),
    excluded,
    meetsTarget,
    reason,
  };
}

/** The most useful single caveat for the pick, most severe first. */
function explain(lane: ScoredLane | undefined, meetsTarget: boolean): SelectionReason {
  if (!lane) return 'no-candidate';
  if (lane.height === null) return 'unmeasured';
  if (!meetsTarget) return 'reduced-quality';
  if (lane.band === BAND_COOLING) {
    return lane.reasons.includes('unreliable') ? 'unreliable' : 'recent-failure';
  }
  if (lane.aboveTarget) return 'above-target';
  return 'verified-quality';
}
