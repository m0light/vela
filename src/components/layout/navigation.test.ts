import { describe, expect, it } from 'vitest';
import { START_PAGES } from '@/lib/settings/schema';
import { strings } from '@/lib/strings';
import { primaryNav } from './navigation';

describe('anime navigation', () => {
  it('lists Anime in the primary navigation', () => {
    const anime = primaryNav().find((item) => item.to === '/anime');
    expect(anime?.label).toBe(strings.nav.anime);
  });

  it('offers Anime as a start page', () => {
    expect(START_PAGES.some(([path]) => path === '/anime')).toBe(true);
  });
});
