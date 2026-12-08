import { describe, expect, it } from 'vitest';
import { cn } from './cn';

describe('cn', () => {
  it('keeps token type steps and token colors as distinct classes', () => {
    const merged = cn('bg-accent text-inverse', 'text-small');
    expect(merged).toContain('text-inverse');
    expect(merged).toContain('text-small');
  });

  it('still resolves genuine conflicts of the same group', () => {
    expect(cn('text-muted text-success')).toBe('text-success');
    expect(cn('text-small text-caption')).toBe('text-caption');
  });
});
