import userEvent from '@testing-library/user-event';
import { screen, waitFor } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { createTestPlatform, renderWithProviders } from '@/test/render';
import { strings } from '@/lib/strings';
import type { Platform } from '@/lib/platform/types';
import { OnboardingScreen } from './onboarding-screen';

function renderFlow(platform?: Platform) {
  return renderWithProviders(
    <Routes>
      <Route path="/onboarding" element={<OnboardingScreen />} />
      <Route path="/" element={<div>Home destination</div>} />
    </Routes>,
    platform ? { route: '/onboarding', platform } : { route: '/onboarding' },
  );
}

describe('OnboardingScreen', () => {
  it('renders the two sections without country or server setup', async () => {
    renderFlow();
    expect(screen.getByRole('heading', { name: strings.onboarding.title })).toBeInTheDocument();
    expect(screen.getByText(strings.onboarding.regionStep)).toBeInTheDocument();
    expect(screen.getByText(strings.onboarding.keyStep)).toBeInTheDocument();
    expect(screen.queryByLabelText(strings.settings.country)).toBeNull();
    expect(screen.queryByText(strings.jellyfin.title)).toBeNull();
    expect(screen.queryByLabelText(/email/i)).toBeNull();
    await screen.findByLabelText(strings.settings.tmdbKey);
    expect(screen.getByText(strings.onboarding.getKeyLink)).toBeInTheDocument();
  });

  it('does not accept a malformed TMDB key but can still be skipped', async () => {
    const user = userEvent.setup();
    renderFlow();
    await user.type(await screen.findByLabelText(strings.settings.tmdbKey), 'nope');
    await user.click(screen.getByRole('button', { name: strings.actions.continue }));
    expect(await screen.findByRole('alert')).toHaveTextContent(strings.onboarding.invalidKey);

    await user.click(screen.getByRole('button', { name: strings.actions.skip }));
    await user.click(await screen.findByRole('button', { name: strings.onboarding.skipAnyway }));
    await waitFor(() => expect(screen.getByText('Home destination')).toBeInTheDocument());
  });

  it('skips the key field when the build already has a credential', async () => {
    renderFlow(createTestPlatform({ tmdbSource: 'builtin' }));
    expect(await screen.findByText(strings.onboarding.keyIncluded)).toBeInTheDocument();
    expect(screen.queryByLabelText(strings.settings.tmdbKey)).toBeNull();
  });
});
