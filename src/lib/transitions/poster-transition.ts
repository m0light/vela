import { create } from 'zustand';
import type { MediaType } from '@/lib/types';

export interface PosterRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface PosterTransitionSource {
  /** Identity of the destination title, in `movie:603` form. */
  key: string;
  /** Route the pressed card is about to open. */
  href: string;
  rect: PosterRect;
  /** Source corner radius in px. */
  radius: number;
  /** The image already on screen; a decoded clone avoids a blank first frame. */
  image: HTMLImageElement | null;
  title: string;
  /** When the press happened, in performance.now() time. */
  startedAt: number;
  /** Immediate destination guess; travel starts before the lazy page mounts. */
  predicted: PosterTransitionTarget;
}

export type PosterTargetKind = 'skeleton' | 'content';

export interface PosterTransitionTarget {
  rect: PosterRect;
  radius: number;
  /** Measured targets say whether the route skeleton or the real hero owns them. */
  kind?: PosterTargetKind;
}

/** Geometry needed to predict the title hero before its data arrives. */
export interface PosterLayout {
  viewportWidth: number;
  viewportHeight: number;
  /** Viewport x of the scroll container's client box. */
  mainLeft: number;
  /** Client width of the scroll container, excluding its scrollbar. */
  mainWidth: number;
  /** Viewport y of the top of the scroll container's content. */
  contentTop: number;
  gutter: number;
  posterWidth: number;
  posterWidthLarge: number;
  /** The phone poster column; the title page stacks it above the copy. */
  posterWidthSmall: number;
  posterRadius: number;
  rtl: boolean;
}

const HERO_MIN_HEIGHT = 500;
const HERO_MAX_HEIGHT = 720;
const HERO_VIEWPORT_RATIO = 0.64;
const HERO_BOTTOM_PADDING = 48;
const MOBILE_HERO_TOP_PADDING = 96;
const SM_BREAKPOINT = 640;
const LG_BREAKPOINT = 1024;

/**
 * Minimum time the title skeleton stays on screen after a poster press. The
 * data request can finish in 50 ms or 3 s; holding the skeleton for one beat
 * makes the shared-element handoff feel the same every time.
 */
export const POSTER_SKELETON_MS = 1000;

/** Milliseconds left before the skeleton may give way to the real content. */
export function skeletonRemainingMs(startedAt: number, now = performance.now()): number {
  return Math.max(0, POSTER_SKELETON_MS - (now - startedAt));
}

function heroHeight(viewportHeight: number): number {
  return Math.min(HERO_MAX_HEIGHT, Math.max(HERO_MIN_HEIGHT, viewportHeight * HERO_VIEWPORT_RATIO));
}

/**
 * Predicts where the title hero will put its poster. The title route is lazy
 * and fetches detail data, so waiting for the real slot would leave the pressed
 * cover still for hundreds of milliseconds. The prediction starts the arc
 * immediately; the measured slot then corrects the last few pixels.
 */
export function predictPosterTarget(layout: PosterLayout): PosterTransitionTarget {
  const height = heroHeight(layout.viewportHeight);

  // Phones stack the poster above the title copy. The poster stays a poster,
  // so the pressed card is already almost the right size and only has to lift
  // into place. The hero's top padding fixes the slot while the copy is tall
  // enough to fill the band; a short copy is corrected by the measured target.
  if (layout.viewportWidth < SM_BREAKPOINT) {
    const width = layout.posterWidthSmall;
    const posterHeight = Math.round((width - 2) * 1.5 + 2);
    const left = layout.rtl
      ? layout.mainLeft + layout.mainWidth - layout.gutter - width
      : layout.mainLeft + layout.gutter;
    return {
      rect: {
        left,
        top: layout.contentTop + MOBILE_HERO_TOP_PADDING,
        width,
        height: posterHeight,
      },
      radius: layout.posterRadius,
    };
  }

  const width =
    layout.viewportWidth >= LG_BREAKPOINT ? layout.posterWidthLarge : layout.posterWidth;
  const posterHeight = Math.round((width - 2) * 1.5 + 2);
  const left = layout.rtl
    ? layout.mainLeft + layout.mainWidth - layout.gutter - width
    : layout.mainLeft + layout.gutter;
  return {
    rect: {
      left,
      top: layout.contentTop + height - HERO_BOTTOM_PADDING - posterHeight,
      width,
      height: posterHeight,
    },
    radius: layout.posterRadius,
  };
}

interface PosterTransitionState {
  source: PosterTransitionSource | null;
  target: PosterTransitionTarget | null;
  /** True once the clone has landed and the real poster may show through. */
  handedOff: boolean;
  begin: (source: PosterTransitionSource) => void;
  land: (key: string, target: PosterTransitionTarget) => void;
  handOff: () => void;
  finish: () => void;
}

/**
 * Shared-element handoff between a poster card and the title page's poster.
 * The card records the source rect, the title hero measures the destination,
 * and the overlay animates between the two while the router swaps pages.
 */
export const usePosterTransition = create<PosterTransitionState>((set, get) => ({
  source: null,
  target: null,
  handedOff: false,
  begin: (source) => set({ source, target: null, handedOff: false }),
  land: (key, target) => {
    if (get().source?.key !== key) return;
    set({ target });
  },
  handOff: () => {
    if (get().source) set({ handedOff: true });
  },
  finish: () => set({ source: null, target: null, handedOff: false }),
}));

export function posterKey(mediaType: MediaType, id: number): string {
  return `${mediaType}:${id}`;
}

let posterHold: HTMLDivElement | null = null;

/**
 * Moves the pressed poster into a hidden holding layer until the shared-element
 * overlay adopts it. A clone made from a loaded <img> starts a new load, so the
 * flying frame can flash its fallback background for a frame; moving the live
 * image preserves the decoded bitmap. A src-less stand-in is left in the card
 * so React can still unmount that subtree safely.
 */
export function holdPosterImage(image: HTMLImageElement | null): HTMLImageElement | null {
  if (!image) return null;
  if (typeof document === 'undefined' || !document.body) return image;

  const bounds = image.getBoundingClientRect();
  const placeholder = image.cloneNode(false) as HTMLImageElement;
  placeholder.removeAttribute('src');
  placeholder.removeAttribute('srcset');
  placeholder.removeAttribute('sizes');
  image.replaceWith(placeholder);

  if (!posterHold || !posterHold.isConnected) {
    posterHold = document.createElement('div');
    posterHold.setAttribute('aria-hidden', 'true');
    posterHold.style.cssText =
      'position:fixed;left:0;top:0;overflow:hidden;opacity:0;pointer-events:none;';
    document.body.appendChild(posterHold);
  }
  posterHold.style.width = `${Math.max(1, Math.round(bounds.width))}px`;
  posterHold.style.height = `${Math.max(1, Math.round(bounds.height))}px`;
  posterHold.replaceChildren(image);
  return image;
}

export function posterHref(mediaType: MediaType, id: number): string {
  return `/title/${mediaType}/${id}`;
}

export function rectOf(element: Element): PosterRect {
  const rect = element.getBoundingClientRect();
  return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
}

/** Corner radius in px. Display-none elements and jsdom report 0. */
export function radiusOf(element: Element): number {
  const radius = Number.parseFloat(getComputedStyle(element).borderTopLeftRadius);
  return Number.isFinite(radius) ? radius : 0;
}

/**
 * The title page now shows its poster on every breakpoint, so the measured
 * poster slot is the destination everywhere. The stage remains a fallback for
 * a hidden or not-yet-laid-out poster.
 */
export function measurePosterTarget(
  poster: Element | null,
  stage: Element | null,
  kind: PosterTargetKind,
): PosterTransitionTarget | null {
  const bounds = poster?.getBoundingClientRect();
  const element = bounds && bounds.width > 0 && bounds.height > 0 ? poster : stage;
  if (!element) return null;
  const rect = rectOf(element);
  if (rect.width < 1 || rect.height < 1) return null;
  return { rect, radius: radiusOf(element), kind };
}

/** Both the OS preference and the in-app setting collapse the transition. */
export function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}
