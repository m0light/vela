import { describe, expect, it } from 'vitest';
import { currentAnimeSeason } from './season';

function local(monthIndex: number, day: number, hour = 12, minute = 0, second = 0): Date {
  return new Date(2026, monthIndex, day, hour, minute, second);
}

describe('currentAnimeSeason', () => {
  it.each([
    ['winter start', local(0, 15), 'WINTER', 2026],
    ['winter end', local(2, 31, 23, 59, 59), 'WINTER', 2026],
    ['spring start', local(3, 1, 0, 0, 0), 'SPRING', 2026],
    ['spring end', local(5, 30, 23, 59, 59), 'SPRING', 2026],
    ['summer start', local(6, 1, 0, 0, 0), 'SUMMER', 2026],
    ['summer end', local(8, 30, 23, 59, 59), 'SUMMER', 2026],
    ['fall start', local(9, 1, 0, 0, 0), 'FALL', 2026],
    ['fall end', local(11, 31, 23, 59, 59), 'FALL', 2026],
  ] as const)('maps %s to %s %i', (_label, date, season, year) => {
    expect(currentAnimeSeason(date)).toEqual({ season, year });
  });
});
