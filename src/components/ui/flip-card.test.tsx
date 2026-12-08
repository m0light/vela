import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { FlipCard } from './flip-card';

describe('FlipCard', () => {
  it('flips on a click and reports the target face', async () => {
    const user = userEvent.setup();
    const onFlipChange = vi.fn();
    render(
      <FlipCard
        ariaLabel="Test cover"
        front={<span>Front face</span>}
        back={<span>Back face</span>}
        onFlipChange={onFlipChange}
      />,
    );

    const card = screen.getByRole('button', { name: 'Test cover' });
    expect(card).toHaveAttribute('aria-pressed', 'false');

    await user.click(card);

    expect(card).toHaveAttribute('aria-pressed', 'true');
    expect(onFlipChange).toHaveBeenCalledWith(true);
  });

  it('drops its button semantics and click flip when interactive is false', async () => {
    const user = userEvent.setup();
    const onFlipChange = vi.fn();
    const { container } = render(
      <FlipCard
        interactive={false}
        ariaLabel="Static cover"
        front={<span>Front face</span>}
        back={<span>Back face</span>}
        onFlipChange={onFlipChange}
      />,
    );

    const card = container.firstElementChild as HTMLElement;
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(card).not.toHaveAttribute('tabindex');
    expect(card).toHaveAttribute('data-static');

    await user.click(card);

    expect(onFlipChange).not.toHaveBeenCalled();
  });

  it('follows the controlled flipped prop', () => {
    const { rerender } = render(<FlipCard ariaLabel="Controlled cover" flipped={false} />);
    const card = screen.getByRole('button', { name: 'Controlled cover' });

    expect(card).toHaveAttribute('aria-pressed', 'false');

    rerender(<FlipCard ariaLabel="Controlled cover" flipped />);

    expect(card).toHaveAttribute('aria-pressed', 'true');
  });
});
