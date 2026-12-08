import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { mapAnime } from '@/lib/api/anilist/mappers';
import { strings } from '@/lib/strings';
import { frierenRaw } from '@/test/fixtures/anilist';
import { createTestPlatform, renderWithProviders } from '@/test/render';
import { AnimeInfoDialog } from './anime-info-dialog';

describe('AnimeInfoDialog', () => {
  it('shows the AniList entry and opens its page', async () => {
    const platform = createTestPlatform();
    const openExternal = vi.fn(async () => undefined);
    platform.openExternal = openExternal;

    renderWithProviders(<AnimeInfoDialog anime={mapAnime(frierenRaw)} onClose={vi.fn()} />, {
      platform,
    });

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Frieren/ })).toHaveAttribute('dir', 'auto');
    expect(screen.getByText(/The elf mage Frieren/)).toHaveAttribute('dir', 'auto');
    expect(screen.getByText(strings.anime.score)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: strings.anime.openOnAniList }));
    expect(openExternal).toHaveBeenCalledWith('https://anilist.co/anime/154587');
  });
});
