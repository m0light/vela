import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { strings } from '@/lib/strings';
import { server } from '@/test/msw';
import { createTestPlatform, renderWithProviders } from '@/test/render';
import { SettingsScreen } from './settings-screen';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('SettingsScreen', () => {
  it('renders the section rail and opens playback by default', async () => {
    renderWithProviders(<SettingsScreen />);

    expect(screen.getByRole('heading', { name: strings.settings.title })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: strings.settings.navLabel })).toBeInTheDocument();
    for (const label of Object.values(strings.settings.nav)) {
      expect(screen.getByRole('link', { name: label })).toBeInTheDocument();
    }
    expect(
      screen.getByRole('heading', { level: 2, name: strings.settings.nav.playback }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { level: 2, name: strings.settings.nav.appearance }),
    ).toBeNull();
    expect(await screen.findByText(strings.settings.savedIndicator)).toBeInTheDocument();
  });

  it('switches the visible section from the rail', async () => {
    const user = userEvent.setup();
    renderWithProviders(<SettingsScreen />);

    await user.click(screen.getByRole('link', { name: strings.settings.nav.appearance }));

    expect(
      screen.getByRole('heading', { level: 2, name: strings.settings.nav.appearance }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: strings.settings.nav.appearance })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(
      screen.queryByRole('heading', { level: 2, name: strings.settings.nav.playback }),
    ).toBeNull();
  });

  it('resolves legacy settings deep links to the section that absorbed them', () => {
    renderWithProviders(<SettingsScreen />, { route: '/settings?tab=connections' });

    expect(
      screen.getByRole('heading', { level: 2, name: strings.settings.nav.services }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: strings.settings.nav.services })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('persists a TMDB key without displaying it again', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    server.use(http.get('https://api.themoviedb.org/3/configuration', () => HttpResponse.json({})));
    const user = userEvent.setup();
    const { platform } = renderWithProviders(<SettingsScreen />, {
      route: '/settings?tab=services',
    });

    await user.type(
      await screen.findByLabelText(strings.settings.tmdbKey),
      'abcdef0123456789abcdef',
    );
    await user.click(screen.getByRole('button', { name: strings.settings.saveTmdbKey }));

    expect((await screen.findAllByText(strings.settings.keychainSaved)).length).toBeGreaterThan(0);
    expect(await platform.secrets.get('TmdbApiKey')).toBe('abcdef0123456789abcdef');
    expect(screen.queryByLabelText(strings.settings.tmdbKey)).toBeNull();
  });

  it('shows the built-in credential instead of a key field', async () => {
    renderWithProviders(<SettingsScreen />, {
      platform: createTestPlatform({ tmdbSource: 'builtin' }),
      route: '/settings?tab=services',
    });

    expect(await screen.findByText(strings.settings.builtinKeyHint)).toBeInTheDocument();
    expect(screen.queryByLabelText(strings.settings.tmdbKey)).toBeNull();
  });

  it('persists country changes through the repository', async () => {
    const user = userEvent.setup();
    const { platform } = renderWithProviders(<SettingsScreen />, {
      route: '/settings?tab=region',
    });

    await user.selectOptions(screen.getByLabelText(strings.settings.country), 'DE');

    expect(await platform.db.settings.get('country')).toBe('"DE"');
  });

  it('offers only English and Arabic and persists the interface language', async () => {
    const user = userEvent.setup();
    const { platform } = renderWithProviders(<SettingsScreen />, {
      route: '/settings?tab=region',
    });

    const appLanguage = screen.getByLabelText(strings.settings.appLanguage) as HTMLSelectElement;
    const metadataLanguage = screen.getByLabelText(strings.settings.language) as HTMLSelectElement;
    expect([...appLanguage.options].map((option) => option.value)).toEqual(['en', 'ar']);
    expect([...metadataLanguage.options].map((option) => option.value)).toEqual(['en-US', 'ar']);

    await user.selectOptions(appLanguage, 'ar');

    expect(await platform.db.settings.get('appLanguage')).toBe('"ar"');
  });

  it('persists the adult titles toggle', async () => {
    const user = userEvent.setup();
    const { platform } = renderWithProviders(<SettingsScreen />, {
      route: '/settings?tab=region',
    });

    await user.click(screen.getByRole('switch', { name: strings.settings.includeAdult }));

    expect(await platform.db.settings.get('includeAdult')).toBe('true');
  });

  it('switches the theme from the Appearance section', async () => {
    const user = userEvent.setup();
    const { platform } = renderWithProviders(<SettingsScreen />, {
      route: '/settings?tab=appearance',
    });

    await user.click(screen.getByRole('button', { name: 'Light' }));

    expect(await platform.db.settings.get('theme')).toBe('"light"');
    expect(screen.getByRole('button', { name: 'Light', pressed: true })).toBeInTheDocument();
  });

  it('persists subtitle size from the Subtitles section', async () => {
    const user = userEvent.setup();
    const { platform } = renderWithProviders(<SettingsScreen />, {
      route: '/settings?tab=subtitles',
    });

    await user.selectOptions(screen.getByLabelText(strings.settings.subtitleFontSize), 'large');

    await waitFor(async () =>
      expect(await platform.db.settings.get('subtitleSize')).toBe('"large"'),
    );
  });

  it('clears the metadata cache for real and reports success', async () => {
    const user = userEvent.setup();
    const { platform } = renderWithProviders(<SettingsScreen />, {
      route: '/settings?tab=device',
    });
    await platform.db.metadataCache.set('key', 'value', Date.now() + 60_000);

    await user.click(screen.getByRole('button', { name: strings.settings.clearCache }));
    const confirm = screen.getAllByRole('button', { name: strings.settings.clearCache }).at(-1);
    expect(confirm).toBeDefined();
    await user.click(confirm!);

    expect(await platform.db.metadataCache.get('key')).toBeNull();
  });

  it('creates a profile from the Profiles section', async () => {
    const user = userEvent.setup();
    renderWithProviders(<SettingsScreen />, { route: '/settings?tab=profiles' });

    await user.type(await screen.findByLabelText(strings.profile.profileName), 'Guest profile');
    await user.click(screen.getByRole('button', { name: strings.actions.create }));

    expect(await screen.findByText('Guest profile')).toBeInTheDocument();
  });
});
