import { describe, expect, it } from 'vitest';
import { editDistance, fuzzyScore, normalizeText } from './fuzzy';

describe('normalizeText', () => {
  it('lowercases and strips accents and punctuation', () => {
    expect(normalizeText('Amélie!')).toBe('amelie');
    expect(normalizeText('  The   Kid  ')).toBe('the kid');
  });
});

describe('editDistance', () => {
  it('measures single-character edits', () => {
    expect(editDistance('kitten', 'sitting')).toBe(3);
    expect(editDistance('same', 'same')).toBe(0);
  });
});

describe('fuzzyScore', () => {
  it('ranks exact, prefix and substring matches highest', () => {
    expect(fuzzyScore('nosferatu', 'Nosferatu')).toBe(100);
    expect(fuzzyScore('nosf', 'Nosferatu')).toBe(90);
    expect(fuzzyScore('living dead', 'Night of the Living Dead')).toBe(80);
  });

  it('matches reordered words and small typos', () => {
    expect(fuzzyScore('dead living', 'Night of the Living Dead')).toBe(60);
    expect(fuzzyScore('nosferatuu', 'Nosferatu')).toBeGreaterThan(0);
    expect(fuzzyScore('metropolos', 'Metropolis')).toBeGreaterThan(0);
  });

  it('returns zero when nothing is close', () => {
    expect(fuzzyScore('zzzz', 'Metropolis')).toBe(0);
    expect(fuzzyScore('', 'Metropolis')).toBe(0);
  });
});
