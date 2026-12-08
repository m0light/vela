import type { SubtitleCue } from './types';

/**
 * Aligns a downloaded subtitle file to a track that is already known to be in
 * sync. Both files are assumed to describe the same cut, so the displacement
 * is constant; the function finds the shift that makes the most cue starts
 * coincide. It is deliberately not an fps conversion: it never reads metadata,
 * only the two cue timelines.
 */
export interface SubtitleAlignmentReference {
  cues: readonly SubtitleCue[];
  /** The reference track's saved offset; its cues are shifted by this much. */
  offsetMs: number;
}

export interface SubtitleAlignmentOptions {
  /** Largest correction considered, in milliseconds. */
  maxOffsetMs?: number;
  /** Coarse search step. The result is refined by the median displacement. */
  stepMs?: number;
  /** How close two cue starts must be to count as the same line. */
  toleranceMs?: number;
  minMatches?: number;
}

export interface SubtitleAlignment {
  offsetMs: number;
  /** Matched cue starts divided by the smaller cue count, capped at 1. */
  confidence: number;
  matches: number;
}

function lowerBound(values: readonly number[], target: number): number {
  let low = 0;
  let high = values.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if ((values[mid] ?? 0) < target) low = mid + 1;
    else high = mid;
  }
  return low;
}

function nearestValue(values: readonly number[], target: number): number | undefined {
  const index = lowerBound(values, target);
  const previous = index > 0 ? values[index - 1] : undefined;
  const next = index < values.length ? values[index] : undefined;
  if (previous === undefined) return next;
  if (next === undefined) return previous;
  return Math.abs(target - previous) <= Math.abs(target - next) ? previous : next;
}

export function alignSubtitleCues(
  reference: SubtitleAlignmentReference,
  targetCues: readonly SubtitleCue[],
  options: SubtitleAlignmentOptions = {},
): SubtitleAlignment | null {
  const maxOffsetMs = options.maxOffsetMs ?? 60_000;
  const stepMs = options.stepMs ?? 100;
  const toleranceMs = options.toleranceMs ?? 250;

  const referenceStarts = reference.cues
    .map((cue) => cue.start + reference.offsetMs / 1000)
    .sort((a, b) => a - b);
  const targetStarts = targetCues.map((cue) => cue.start).sort((a, b) => a - b);
  const tolerance = toleranceMs / 1000;
  const smallerCount = Math.min(referenceStarts.length, targetStarts.length);
  // A merged track can have half the cues of its reference; scale the floor so
  // it still qualifies, while a tiny forced/signs file cannot.
  const minMatches = options.minMatches ?? Math.max(4, Math.min(12, Math.floor(smallerCount / 2)));
  if (smallerCount < minMatches) return null;

  let bestDeltaMs = 0;
  let bestMatches = 0;
  for (let deltaMs = -maxOffsetMs; deltaMs <= maxOffsetMs; deltaMs += stepMs) {
    const delta = deltaMs / 1000;
    let matches = 0;
    for (const targetStart of targetStarts) {
      const nearest = nearestValue(referenceStarts, targetStart + delta);
      if (nearest !== undefined && Math.abs(targetStart + delta - nearest) <= tolerance) {
        matches += 1;
      }
    }
    if (matches > bestMatches) {
      bestMatches = matches;
      bestDeltaMs = deltaMs;
    }
  }

  if (bestMatches < minMatches) return null;

  // The coarse grid gives the neighbourhood; the median of the actual matched
  // displacements removes the grid error.
  const bestDelta = bestDeltaMs / 1000;
  const displacements: number[] = [];
  for (const targetStart of targetStarts) {
    const nearest = nearestValue(referenceStarts, targetStart + bestDelta);
    if (nearest === undefined) continue;
    if (Math.abs(targetStart + bestDelta - nearest) <= tolerance) {
      displacements.push(nearest - targetStart);
    }
  }
  if (displacements.length < minMatches) return null;

  displacements.sort((a, b) => a - b);
  const median = displacements[Math.floor(displacements.length / 2)] ?? bestDelta;
  return {
    offsetMs: Math.round(median * 1000),
    confidence: Math.min(1, displacements.length / smallerCount),
    matches: displacements.length,
  };
}
