import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { useLocation } from 'react-router-dom';
import { strings } from '@/lib/strings';
import type { CastMember } from '@/lib/types';
import { renderWithProviders } from '@/test/render';
import { CastRail } from './cast-rail';

const member: CastMember = {
  id: 287,
  name: 'Brad Pitt',
  character: 'Tyler Durden',
  profilePath: null,
  order: 0,
};

function LocationProbe(): React.JSX.Element {
  const location = useLocation();
  return <span data-testid="pathname">{location.pathname}</span>;
}

describe('CastRail', () => {
  it('flips to the profile action from the middle button', async () => {
    const user = userEvent.setup();
    renderWithProviders(<CastRail cast={[member]} />);

    const flip = screen.getByRole('button', { name: `${strings.actions.flipCard}: Brad Pitt` });
    expect(flip).toHaveAttribute('aria-pressed', 'false');
    expect(
      screen.queryByRole('link', { name: `${strings.actions.viewProfile}: Brad Pitt` }),
    ).not.toBeInTheDocument();

    await user.click(flip);

    await waitFor(() => expect(flip).toHaveAttribute('aria-pressed', 'true'));
    expect(
      screen.getByRole('link', { name: `${strings.actions.viewProfile}: Brad Pitt` }),
    ).toHaveAttribute('href', `/person/${member.id}`);
  });

  it('opens the person page when the cover is clicked', async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(
      <>
        <CastRail cast={[member]} />
        <LocationProbe />
      </>,
    );

    const poster = container.querySelector<HTMLElement>('.flip-card');
    expect(poster).not.toBeNull();

    await user.click(poster as HTMLElement);

    expect(screen.getByTestId('pathname')).toHaveTextContent(`/person/${member.id}`);
  });
});
