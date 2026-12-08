import { describe, expect, it } from 'vitest';
import { youtubeEmbedUrl } from './youtube';

describe('youtubeEmbedUrl', () => {
  it('builds a privacy-enhanced embed URL for a valid key', () => {
    expect(youtubeEmbedUrl('dQw4w9WgXcQ')).toBe(
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&rel=0',
    );
  });

  it('rejects keys that could break out of the path', () => {
    expect(youtubeEmbedUrl('')).toBeNull();
    expect(youtubeEmbedUrl('short')).toBeNull();
    expect(youtubeEmbedUrl('abc/def')).toBeNull();
    expect(youtubeEmbedUrl('abc?autoplay=0')).toBeNull();
    expect(youtubeEmbedUrl('https://evil.test')).toBeNull();
  });
});
