import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { strings } from '@/lib/strings';
import { createTestPlatform, renderWithProviders } from '@/test/render';
import { Artwork } from './artwork';
import { MediaCard } from './media-card';

describe('Artwork', () => {
  it('renders AniList CDN artwork and falls back for a missing path', () => {
    const { container } = render(
      <Artwork
        path="https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx154587.jpg"
        alt=""
        size="w342"
      />,
    );
    expect(container.querySelector('img')?.getAttribute('src')).toContain('s4.anilist.co');

    const missing = render(<Artwork path={null} alt="" size="w342" fallback={<span>FR</span>} />);
    expect(missing.getByText('FR')).toBeInTheDocument();
  });
});

describe('MediaCard', () => {
  it('shows the AniList score and format without fetching IMDb', async () => {
    const imdbRatings = vi.fn(async () => ({}));
    const platform = createTestPlatform({
      tmdbSource: 'builtin',
      imdbConfigured: true,
      imdbRatings,
    });

    renderWithProviders(
      <MediaCard
        item={{
          id: 209867,
          mediaType: 'tv',
          title: 'Frieren',
          overview: 'An elf walks.',
          posterPath: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx154587.jpg',
          backdropPath: null,
          year: '2023',
          voteAverage: 9.2,
          voteCount: 0,
          genreIds: [],
          popularity: 500000,
          adult: false,
          anilistScore: 92,
          animeFormat: 'TV',
        }}
      />,
      { platform },
    );

    expect((await screen.findAllByText('9.2')).length).toBeGreaterThan(0);
    expect(screen.getAllByText(strings.title.anilist).length).toBeGreaterThan(0);
    expect(screen.getAllByText(strings.anime.formats.tv).length).toBeGreaterThan(0);
    expect(imdbRatings).not.toHaveBeenCalled();
  });
});
