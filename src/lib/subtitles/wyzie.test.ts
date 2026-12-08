import { describe, expect, it } from 'vitest';
import { buildWyzieSearchUrl, isWyzieDownloadUrl, wyzieDownloadUrl, wyzieTitleId } from './wyzie';
import type { SubtitleSearchRequest } from './types';

const movie: SubtitleSearchRequest = {
  tmdbId: 27205,
  imdbId: 'tt1375666',
  mediaType: 'movie',
  titles: ['Inception'],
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

describe('Wyzie request building', () => {
  it('prefers the IMDb id and asks for clean SRT', () => {
    const url = buildWyzieSearchUrl(movie, 'ar', 'test-key');
    expect(url).not.toBeNull();
    expect(url?.origin).toBe('https://sub.wyzie.io');
    expect(url?.pathname).toBe('/search');
    expect(url?.searchParams.get('id')).toBe('tt1375666');
    expect(url?.searchParams.get('language')).toBe('ar');
    expect(url?.searchParams.get('format')).toBe('srt,vtt');
    expect(url?.searchParams.get('machine')).toBe('exclude');
    expect(url?.searchParams.get('key')).toBe('test-key');
  });

  it('adds season and episode for series', () => {
    const url = buildWyzieSearchUrl(episode, 'en', 'test-key');
    expect(url?.searchParams.get('season')).toBe('1');
    expect(url?.searchParams.get('episode')).toBe('3');
  });

  it('falls back to the TMDB id', () => {
    const url = buildWyzieSearchUrl({ ...movie, imdbId: null }, 'en', 'test-key');
    expect(url?.searchParams.get('id')).toBe('27205');
    expect(wyzieTitleId({ ...movie, imdbId: null })).toBe('27205');
    expect(wyzieTitleId({ ...movie, imdbId: null, tmdbId: 0 })).toBeNull();
  });

  it('accepts only HTTPS Wyzie download links', () => {
    expect(isWyzieDownloadUrl('https://sub.wyzie.io/c/abc?id=1')).toBe(true);
    expect(isWyzieDownloadUrl('https://wyzie.io/file.srt')).toBe(true);
    expect(isWyzieDownloadUrl('http://sub.wyzie.io/c/abc')).toBe(false);
    expect(isWyzieDownloadUrl('https://wyzie.io.evil.test/file.srt')).toBe(false);
  });

  it('asks for converted, plain SRT on download', () => {
    const url = wyzieDownloadUrl('https://sub.wyzie.io/c/abc?lang=ar');
    expect(url?.searchParams.get('to')).toBe('srt');
    expect(url?.searchParams.get('plain')).toBe('1');
    expect(url?.searchParams.get('lang')).toBe('ar');
    expect(wyzieDownloadUrl('https://evil.test/file.srt')).toBeNull();
  });
});
