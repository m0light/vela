import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Button, buttonVariants } from './button';

describe('Button', () => {
  it.each(['primary', 'secondary', 'ghost', 'danger'] as const)(
    'applies the %s variant classes',
    (variant) => {
      expect(buttonVariants({ variant })).toContain(
        {
          primary: 'bg-accent',
          secondary: 'bg-surface-soft',
          ghost: 'bg-transparent',
          danger: 'text-danger',
        }[variant],
      );
      render(<Button variant={variant}>Action</Button>);
      expect(screen.getByRole('button', { name: 'Action' })).toBeInTheDocument();
    },
  );

  it('applies the selected size', () => {
    render(<Button size="lg">Action</Button>);
    expect(screen.getByRole('button', { name: 'Action' })).toHaveClass('h-control-xl');
  });

  it('calls onClick and defaults to type="button"', async () => {
    const onClick = vi.fn();
    const user = userEvent.setup();
    render(<Button onClick={onClick}>Action</Button>);
    const button = screen.getByRole('button', { name: 'Action' });
    expect(button).toHaveAttribute('type', 'button');
    await user.click(button);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('does not fire when disabled', async () => {
    const onClick = vi.fn();
    const user = userEvent.setup();
    render(
      <Button disabled onClick={onClick}>
        Action
      </Button>,
    );
    await user.click(screen.getByRole('button', { name: 'Action' }));
    expect(onClick).not.toHaveBeenCalled();
  });

  it('shows a spinner, sets aria-busy and disables while loading', () => {
    render(<Button loading>Action</Button>);
    const button = screen.getByRole('button', { name: 'Action' });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByTestId('button-spinner')).toBeInTheDocument();
    expect(button).toHaveTextContent('Action');
  });

  it('renders the child element when asChild is set', () => {
    render(
      <Button asChild variant="ghost">
        <a href="#/dev/ui">Open</a>
      </Button>,
    );
    const link = screen.getByRole('link', { name: 'Open' });
    expect(link).toHaveClass('bg-transparent');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
