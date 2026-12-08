import '@testing-library/jest-dom/vitest';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Skeleton } from './skeleton';

describe('Skeleton', () => {
  it('renders the requested number of shimmering blocks', () => {
    const { container } = render(<Skeleton variant="card" count={2} />);
    expect(container.querySelectorAll('.skeleton-shimmer')).toHaveLength(2);
  });

  it.each(['text', 'card', 'hero', 'rail'] as const)('supports the %s variant', (variant) => {
    const { container } = render(<Skeleton variant={variant} />);
    expect(container.firstElementChild).toHaveAttribute('data-variant', variant);
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
    expect(container.querySelector('.skeleton-shimmer')).not.toBeNull();
  });
});
