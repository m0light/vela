import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Badge } from './badge';

describe('Badge', () => {
  it('renders its content with the neutral variant by default', () => {
    render(<Badge>Free</Badge>);
    expect(screen.getByText('Free')).toHaveClass('micro');
  });

  it.each(['gold', 'success', 'warning', 'danger'] as const)(
    'applies the %s variant classes',
    (variant) => {
      render(<Badge variant={variant}>{variant}</Badge>);
      expect(screen.getByText(variant)).toHaveClass('rounded-full');
    },
  );
});
