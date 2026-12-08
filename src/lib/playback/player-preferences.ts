/**
 * Mapping between the saved player preferences and the HLS levels a stream
 * actually exposes. Kept pure so the fallback rules can be tested without a
 * media element.
 */

export interface QualityLevelLike {
  index: number;
  height: number | null;
  /** Used only to order levels that share the same height. */
  bitrate?: number | null;
}

/** Height encoded in `preferredQuality` (`1080p` → 1080), or `null` for auto. */
export function qualityHeightFromSetting(value: string): number | null {
  const match = /^(\d{3,4})p$/.exec(value);
  return match?.[1] ? Number(match[1]) : null;
}

/**
 * Closest available level to a preferred height. An exact match wins, then the
 * highest level at or below the preference, then the smallest available level.
 */
export function closestLevel(levels: readonly QualityLevelLike[], height: number): number | null {
  const measured = levels.filter(
    (level): level is QualityLevelLike & { height: number } => typeof level.height === 'number',
  );
  if (measured.length === 0) return null;

  const exact = measured.find((level) => level.height === height);
  if (exact) return exact.index;

  const lower = measured
    .filter((level) => level.height <= height)
    .sort((left, right) => right.height - left.height)[0];
  if (lower) return lower.index;

  return measured.sort((left, right) => left.height - right.height)[0]?.index ?? null;
}

/**
 * Highest level a stream offers. Height decides; bitrate breaks a tie between
 * two levels at the same height. Levels without a height are ignored.
 */
export function highestLevel(levels: readonly QualityLevelLike[]): number | null {
  let best: QualityLevelLike | null = null;

  for (const level of levels) {
    if (level.height === null) continue;
    if (best === null) {
      best = level;
      continue;
    }

    const bestHeight = best.height ?? 0;
    if (level.height > bestHeight) {
      best = level;
    } else if (level.height === bestHeight && (level.bitrate ?? 0) > (best.bitrate ?? 0)) {
      best = level;
    }
  }

  return best?.index ?? null;
}
