import { useMediaQuery } from '@/lib/hooks/use-media-query';

/**
 * Phones in landscape are wider than the `md` breakpoint, so width alone must
 * not decide which player chrome to use. Short viewports are phones too.
 */
export const SMALL_PLAYER_QUERY = '(max-width: 767px), (max-height: 520px)';

/** Landscape phones and split-screen windows, where sheet height is scarce. */
export const SHORT_PLAYER_QUERY = '(max-height: 520px)';

export function useSmallPlayer(): boolean {
  return useMediaQuery(SMALL_PLAYER_QUERY);
}

export function useShortPlayer(): boolean {
  return useMediaQuery(SHORT_PLAYER_QUERY);
}
