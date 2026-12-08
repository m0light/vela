import { describe, expect, it } from 'vitest';
import { artworkSrcSet, artworkUrl, imageSrcSet, imageUrl } from './images';

describe('imageSrcSet', () => {
  it('emits numeric width descriptors, not size names', () => {
    const srcSet = imageSrcSet('/poster.jpg', ['w342', 'w500']);
    expect(srcSet).toBe(
      'https://image.tmdb.org/t/p/w342/poster.jpg 342w, https://image.tmdb.org/t/p/w500/poster.jpg 500w',
    );
  });

  it('handles the original size explicitly', () => {
    expect(imageSrcSet('/poster.jpg', ['original'])).toContain(' 2000w');
  });

  it('deduplicates widths and skips malformed paths', () => {
    const srcSet = imageSrcSet('/poster.jpg', ['w342', 'w342', 'w500']);
    expect(srcSet?.match(/342w/g)).toHaveLength(1);
    expect(imageSrcSet(null, ['w500'])).toBeNull();
    expect(imageSrcSet('//evil.example/x.jpg', ['w500'])).toBeNull();
  });

  it('never builds a URL for a missing path', () => {
    expect(imageUrl(null, 'w500')).toBeNull();
    expect(imageUrl('poster.jpg', 'w500')).toBeNull();
  });

  it('passes AniList CDN artwork through and rejects other absolute URLs', () => {
    const anilist = 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx154587.jpg';
    expect(artworkUrl(anilist, 'w500')).toBe(anilist);
    expect(artworkSrcSet(anilist, ['w342', 'w500'])).toBeNull();
    expect(artworkUrl('https://evil.example/poster.jpg', 'w500')).toBeNull();
    expect(artworkSrcSet('https://evil.example/poster.jpg', ['w342'])).toBeNull();
  });
});
