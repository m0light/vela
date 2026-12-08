import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { clampPercent, ProgressBar } from './progress-bar';

describe('ProgressBar', () => {
  it('exposes accessible progress values', () => {
    render(<ProgressBar value={40} label="Episode progress" variant="thin" />);
    const bar = screen.getByRole('progressbar', { name: 'Episode progress' });
    expect(bar).toHaveAttribute('aria-valuemin', '0');
    expect(bar).toHaveAttribute('aria-valuemax', '100');
    expect(bar).toHaveAttribute('aria-valuenow', '40');
    expect(bar).toHaveAttribute('data-variant', 'thin');
  });

  it('clamps out-of-range and non-finite values', () => {
    expect(clampPercent(120)).toBe(100);
    expect(clampPercent(-20)).toBe(0);
    expect(clampPercent(Number.NaN)).toBe(0);

    const { rerender } = render(<ProgressBar value={120} label="Seek" variant="seek" />);
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
    expect(screen.getByRole('progressbar').firstElementChild).toHaveStyle({ width: '100%' });
    rerender(<ProgressBar value={-5} label="Seek" />);
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
  });
});
