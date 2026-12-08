import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import { Search } from 'lucide-react';
import { describe, expect, it } from 'vitest';
import { IconButton } from './icon-button';

describe('IconButton', () => {
  it('uses aria-label as its accessible name', () => {
    render(<IconButton aria-label="Search the catalog" icon={<Search aria-hidden="true" />} />);
    expect(screen.getByRole('button', { name: 'Search the catalog' })).toBeInTheDocument();
  });

  it('marks a loading button as busy', () => {
    render(<IconButton aria-label="Refresh" icon={<Search />} loading />);
    expect(screen.getByRole('button', { name: 'Refresh' })).toHaveAttribute('aria-busy', 'true');
  });
});
