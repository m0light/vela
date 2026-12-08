import { describe, expect, it } from 'vitest';
import {
  buildOpenSubtitlesFeatureSearchUrl,
  buildOpenSubtitlesSearchUrl,
  isOpenSubtitlesDownloadUrl,
  subtitleFileMatchesEpisode,
} from './opensubtitles-request';
import type { SubtitleSearchRequest } from './types';

const movie: SubtitleSearchRequest = {
  tmdbId: 27205,
  imdbId: 'tt1375666',
  mediaType: 'movie',
  titles: ['Inception', '起源'],
  year: '2010',
  season: null,
  episode: null,
};

const episode: SubtitleSearchRequest = {
  tmdbId: 1399,
  imdbId: 'tt0944947',
  mediaType: 'tv',
  titles: ['Game of Thrones'],
  year: '2011',
  season: 1,
  episode: 3,
};

describe('OpenSubtitles request building', () => {
  it('uses TMDB and IMDb ids for movies', () => {
    const url = buildOpenSubtitlesSearchUrl(movie, 'ar');
    expect(url.origin).toBe('https://api.opensubtitles.com');
    expect(url.pathname).toBe('/api/v1/subtitles');
    expect(url.searchParams.get('languages')).toBe('ar');
    expect(url.searchParams.get('tmdb_id')).toBe('27205');
    expect(url.searchParams.get('imdb_id')).toBe('1375666');
    expect(url.searchParams.get('type')).toBe('movie');
    expect(url.searchParams.get('order_by')).toBe('download_count');
    expect(url.searchParams.get('query')).toBeNull();
  });

  it('uses parent ids for television episodes', () => {
    const url = buildOpenSubtitlesSearchUrl(episode, 'en');
    expect(url.searchParams.get('parent_tmdb_id')).toBe('1399');
    expect(url.searchParams.get('parent_imdb_id')).toBe('0944947');
    expect(url.searchParams.get('season_number')).toBe('1');
    expect(url.searchParams.get('episode_number')).toBe('3');
    expect(url.searchParams.get('type')).toBe('episode');
    expect(url.searchParams.get('tmdb_id')).toBeNull();
  });

  it('falls back to a title query without ids', () => {
    const url = buildOpenSubtitlesSearchUrl({ ...movie, tmdbId: 0, imdbId: null }, 'ar');
    expect(url.searchParams.get('query')).toBe('Inception');
    expect(url.searchParams.get('year')).toBe('2010');
    expect(url.searchParams.get('tmdb_id')).toBeNull();
  });

  it('builds a direct feature fallback without episode filters', () => {
    const url = buildOpenSubtitlesFeatureSearchUrl(episode, 'ar');
    expect(url).not.toBeNull();
    expect(url?.searchParams.get('languages')).toBe('ar');
    expect(url?.searchParams.get('imdb_id')).toBe('0944947');
    expect(url?.searchParams.get('parent_imdb_id')).toBeNull();
    expect(url?.searchParams.get('season_number')).toBeNull();
    expect(url?.searchParams.get('episode_number')).toBeNull();
    expect(url?.searchParams.get('type')).toBeNull();
  });

  it('prefers the IMDb id and can fall back to TMDB', () => {
    const byTmdb = buildOpenSubtitlesFeatureSearchUrl({ ...episode, imdbId: null }, 'en');
    expect(byTmdb?.searchParams.get('tmdb_id')).toBe('1399');
    expect(byTmdb?.searchParams.get('imdb_id')).toBeNull();
    expect(
      buildOpenSubtitlesFeatureSearchUrl({ ...episode, tmdbId: 0, imdbId: null }, 'en'),
    ).toBeNull();
  });

  it('accepts only HTTPS OpenSubtitles download hosts', () => {
    expect(isOpenSubtitlesDownloadUrl('https://dl.opensubtitles.com/file/1')).toBe(true);
    expect(isOpenSubtitlesDownloadUrl('https://www.opensubtitles.com/download/1')).toBe(true);
    expect(isOpenSubtitlesDownloadUrl('https://opensubtitles.com/download/1')).toBe(true);
    expect(isOpenSubtitlesDownloadUrl('https://dl.opensubtitles.org/file/1')).toBe(true);
    expect(isOpenSubtitlesDownloadUrl('http://dl.opensubtitles.com/file/1')).toBe(false);
    expect(isOpenSubtitlesDownloadUrl('https://opensubtitles.com.evil.test/file/1')).toBe(false);
    expect(isOpenSubtitlesDownloadUrl('https://evil.test/file/1')).toBe(false);
  });
});

describe('subtitle release matching', () => {
  it('matches legacy OVA files by their parenthesized episode number', () => {
    expect(subtitleFileMatchesEpisode('goldenboy Ova (1)', 1, 1)).toBe(true);
    expect(subtitleFileMatchesEpisode('goldenboy Ova (2)', 1, 1)).toBe(false);
    expect(subtitleFileMatchesEpisode('goldenboy Ova (6)', 1, 6)).toBe(true);
  });

  it('matches explicit season and episode tags, and rejects the wrong season', () => {
    expect(subtitleFileMatchesEpisode('Golden.Boy.S01E01.480p.WEB-DL', 1, 1)).toBe(true);
    expect(subtitleFileMatchesEpisode('GOT.S0802.MEMENTO', 1, 1)).toBe(false);
    expect(subtitleFileMatchesEpisode('GOT.S0802.MEMENTO', 8, 2)).toBe(true);
    expect(subtitleFileMatchesEpisode('Show.1x03.HDTV', 1, 3)).toBe(true);
  });

  it('matches episode numbers in common release layouts', () => {
    expect(subtitleFileMatchesEpisode('[nezumi] Golden Boy 01', 1, 1)).toBe(true);
    expect(
      subtitleFileMatchesEpisode('Golden.Boy.OVA.1995.DVDRip.x264.AC3.EP01-nezumi', 1, 1),
    ).toBe(true);
    expect(subtitleFileMatchesEpisode('Golden.Boy.03.1080p', 1, 3)).toBe(true);
  });

  it('does not mistake release tags for episode numbers', () => {
    expect(subtitleFileMatchesEpisode('Golden.Boy.1995.DVDRip.DDP5.1.1080p.x264', 1, 1)).toBe(
      false,
    );
    expect(subtitleFileMatchesEpisode('Golden.Boy.1995.1080p', 1, 1)).toBe(false);
  });

  it('does not filter when no episode was requested', () => {
    expect(subtitleFileMatchesEpisode(null, null, null)).toBe(true);
  });
});
