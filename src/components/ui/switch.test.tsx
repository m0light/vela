import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { Switch } from './switch';

describe('Switch', () => {
  it('toggles aria-checked when clicked', async () => {
    const user = userEvent.setup();
    render(<Switch aria-label="Reduce motion" />);
    const control = screen.getByRole('switch', { name: 'Reduce motion' });
    expect(control).toHaveAttribute('aria-checked', 'false');
    await user.click(control);
    expect(control).toHaveAttribute('aria-checked', 'true');
  });

  it('associates a visible label and respects disabled', () => {
    render(<Switch label="Autoplay" disabled />);
    const control = screen.getByRole('switch', { name: 'Autoplay' });
    expect(control).toBeDisabled();
  });
});
