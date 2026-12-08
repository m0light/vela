import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { EmptyState } from './empty-state';
import { ErrorState } from './error-state';
import { PageHeader } from './page-header';

describe('EmptyState', () => {
  it('renders copy and triggers its action', async () => {
    const user = userEvent.setup();
    const onAction = vi.fn();
    render(
      <EmptyState
        title="Your list is empty"
        description="Add something to start."
        actionLabel="Browse trending"
        onAction={onAction}
      />,
    );
    expect(screen.getByText('Your list is empty')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Browse trending' }));
    expect(onAction).toHaveBeenCalledOnce();
  });
});

describe('ErrorState', () => {
  it('offers a retry action and an alert role', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    render(<ErrorState onRetry={onRetry} description="Check your connection." />);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledOnce();
  });
});

describe('PageHeader', () => {
  it('renders the page title as an h1 with optional actions', () => {
    render(
      <PageHeader title="Settings" description="Control Vela." actions={<button>Open</button>} />,
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open' })).toBeInTheDocument();
  });
});
