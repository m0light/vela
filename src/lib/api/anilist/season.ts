import type { AnimeSeason } from './types';

/** AniList seasons: winter Jan–Mar, spring Apr–Jun, summer Jul–Sep, fall Oct–Dec. */
export function currentAnimeSeason(now: Date = new Date()): {
  season: AnimeSeason;
  year: number;
} {
  const month = now.getMonth();
  const season: AnimeSeason =
    month < 3 ? 'WINTER' : month < 6 ? 'SPRING' : month < 9 ? 'SUMMER' : 'FALL';
  return { season, year: now.getFullYear() };
}
