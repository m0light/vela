import { render } from '@testing-library/react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MediaSummary } from '@/lib/types';
import { VirtualMediaGrid } from './virtual-media-grid';

const virtualizer = vi.hoisted(() => ({
  getTotalSize: () => 0,
  getVirtualItems: () => [],
  measureElement: () => undefined,
}));

vi.mock('@tanstack/react-virtual', () => ({
  useVirtualizer: vi.fn(() => virtualizer),
}));

function item(index: number): MediaSummary {
  return {
    id: index,
    mediaType: 'movie',
    title: `Movie ${index}`,
    overview: '',
    posterPath: null,
    backdropPath: null,
    year: '2026',
    voteAverage: 0,
    voteCount: 0,
    genreIds: [],
    popularity: 0,
    adult: false,
  };
}

describe('VirtualMediaGrid', () => {
  afterEach(() => {
    document.getElementById('main-content')?.remove();
  });

  it('starts from the live page scroll offset when it mounts mid-scroll', () => {
    const main = document.createElement('main');
    main.id = 'main-content';
    Object.defineProperty(main, 'scrollTop', { configurable: true, value: 4321, writable: true });
    document.body.append(main);

    render(<VirtualMediaGrid items={Array.from({ length: 72 }, (_, index) => item(index))} />);

    const options = vi.mocked(useVirtualizer).mock.calls[0]?.[0];
    const initialOffset = options?.initialOffset;
    expect(initialOffset).toBeTypeOf('function');
    if (typeof initialOffset !== 'function') throw new Error('expected an offset function');
    expect(initialOffset()).toBe(4321);

    main.scrollTop = 777;
    expect(initialOffset()).toBe(777);
  });
});
