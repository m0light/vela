import { describe, expect, it } from 'vitest';
import { assertSafeExternalUrl, isSafeExternalUrl, isSafeServerUrl } from './url';

describe('external URL allowlist', () => {
  it.each([
    'https://www.themoviedb.org/movie/550',
    'https://themoviedb.org/',
    'https://www.imdb.com/title/tt0137523/',
    'https://www.justwatch.com/us/movie/dune',
    'https://archive.org/details/test',
    'https://ia801.us.archive.org/9/items/test/file.mp4',
    'https://vidsrc.pm/embed/movie/786892',
    'https://vidspark.to/tv/241002/1/1',
    'https://vidnest.fun/movie/786892',
    'https://vsembed.ru/embed/tv/1399/1/1',
    'https://anipm.pk/anime/baccano-1333-saozcd',
    'https://embed.settlar.io/embed/v1?t=token',
  ])('accepts %s', (url) => {
    expect(isSafeExternalUrl(url)).toBe(true);
  });

  it.each([
    'http://archive.org/details/test',
    'https://evil.example.com/?next=https://archive.org/',
    'https://user:pass@archive.org/',
    'https://vidsrc.pm.evil.example.com/movie/1',
    'https://evil-vixsrc.to/movie/1',
    'https://vixsrc.to/movie/786892',
    'https://vidrock.to/movie/550',
    'https://vidup.to/movie/550',
    'https://player.vidzee.wtf/embed/123',
    'https://vidfast.vc/movie/550',
    'https://javascript:alert(1)',
    'not a url',
  ])('rejects %s', (url) => {
    expect(isSafeExternalUrl(url)).toBe(false);
    expect(() => assertSafeExternalUrl(url)).toThrow();
  });

  it('allows LAN Jellyfin servers but never embedded credentials', () => {
    expect(isSafeServerUrl('http://192.168.1.10:8096')).toBe(true);
    expect(isSafeServerUrl('https://media.example.lan:8920')).toBe(true);
    expect(isSafeServerUrl('ftp://media.example.lan')).toBe(false);
    expect(isSafeServerUrl('https://user:pass@media.example.lan')).toBe(false);
  });
});
