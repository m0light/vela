import { useEffect, useState } from 'react';

export interface UseScrolledOptions {
  /** Re-reads the position when this value changes, such as the route key. */
  resetKey?: string | number | undefined;
  /** Distance in pixels before the page counts as scrolled. */
  threshold?: number | undefined;
}

/**
 * True once the app's main scroll region has left the top of the page.
 * The floating dock uses it to strengthen its glass while content passes
 * underneath.
 */
export function useScrolled({ resetKey, threshold = 12 }: UseScrolledOptions = {}): boolean {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const main = document.getElementById('main-content');
    if (!main) return;

    const update = (): void => {
      setScrolled(main.scrollTop > threshold);
    };

    update();
    main.addEventListener('scroll', update, { passive: true });
    return () => main.removeEventListener('scroll', update);
  }, [resetKey, threshold]);

  return scrolled;
}
