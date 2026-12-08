import { describe, expect, it } from 'vitest';

describe('test setup', () => {
  it('boots jsdom with the polyfills the app relies on', () => {
    expect(document.querySelector('html')).not.toBeNull();
    expect(typeof window.matchMedia).toBe('function');
    expect(typeof window.ResizeObserver).toBe('function');
    expect(typeof window.IntersectionObserver).toBe('function');
  });
});
