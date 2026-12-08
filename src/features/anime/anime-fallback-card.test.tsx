import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { mapAnime } from '@/lib/api/anilist/mappers';
import { strings } from '@/lib/strings';
import { frierenRaw } from '@/test/fixtures/anilist';
import { renderWithProviders } from '@/test/render';
import { AnimeFallbackCard } from './anime-fallback-card';

describe('AnimeFallbackCard', () => {
  it('marks the card as AniList-only and opens the info dialog', async () => {
    const onOpenInfo = vi.fn();
    renderWithProviders(<AnimeFallbackCard anime={mapAnime(frierenRaw)} onOpenInfo={onOpenInfo} />);

    expect(screen.getByText(strings.anime.notLinked)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Frieren/ }));
    expect(onOpenInfo).toHaveBeenCalledTimes(1);
  });
});
