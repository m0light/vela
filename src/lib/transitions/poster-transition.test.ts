import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  holdPosterImage,
  measurePosterTarget,
  posterHref,
  posterKey,
  predictPosterTarget,
  prefersReducedMotion,
  radiusOf,
  rectOf,
  skeletonRemainingMs,
  usePosterTransition,
  type PosterRect,
  type PosterTransitionSource,
  type PosterTransitionTarget,
} from './poster-transition';

const RECT: PosterRect = { left: 10, top: 20, width: 150, height: 225 };
const PREDICTED: PosterTransitionTarget = {
  rect: { left: 32, top: 199, width: 220, height: 329 },
  radius: 12,
};

function source(key = 'movie:12'): PosterTransitionSource {
  return {
    key,
    href: '/title/movie/12',
    rect: RECT,
    radius: 12,
    image: null,
    title: 'Arrival',
    startedAt: 1000,
    predicted: PREDICTED,
  };
}

function domRect(rect: PosterRect): DOMRect {
  return {
    ...rect,
    x: rect.left,
    y: rect.top,
    right: rect.left + rect.width,
    bottom: rect.top + rect.height,
    toJSON: () => ({}),
  } as DOMRect;
}

function withRect(element: HTMLElement, rect: PosterRect): HTMLElement {
  Object.defineProperty(element, 'getBoundingClientRect', { value: () => domRect(rect) });
  return element;
}

beforeEach(() => {
  usePosterTransition.getState().finish();
});

const LAYOUT = {
  viewportWidth: 1440,
  viewportHeight: 900,
  mainLeft: 0,
  mainWidth: 1440,
  contentTop: 0,
  gutter: 32,
  posterWidth: 180,
  posterWidthLarge: 220,
  posterWidthSmall: 148,
  posterRadius: 12,
  rtl: false,
};

describe('predicting the title poster slot', () => {
  it('matches the desktop hero poster geometry', () => {
    expect(predictPosterTarget(LAYOUT)).toEqual({
      rect: { left: 32, top: 199, width: 220, height: 329 },
      radius: 12,
    });
  });

  it('mirrors the slot in right-to-left layouts', () => {
    expect(predictPosterTarget({ ...LAYOUT, rtl: true }).rect).toEqual({
      left: 1188,
      top: 199,
      width: 220,
      height: 329,
    });
  });

  it('uses the smaller poster column on tablets and short screens', () => {
    expect(
      predictPosterTarget({
        ...LAYOUT,
        viewportWidth: 800,
        mainWidth: 800,
        gutter: 24,
      }).rect,
    ).toEqual({ left: 24, top: 259, width: 180, height: 269 });

    expect(predictPosterTarget({ ...LAYOUT, viewportHeight: 600 }).rect).toEqual({
      left: 32,
      top: 123,
      width: 220,
      height: 329,
    });
  });

  it('keeps the poster as a poster in the phone hero', () => {
    const mobile = predictPosterTarget({
      ...LAYOUT,
      viewportWidth: 390,
      viewportHeight: 844,
      mainLeft: 4,
      mainWidth: 382,
      contentTop: 12,
      gutter: 16,
    });
    expect(mobile.rect).toEqual({ left: 20, top: 108, width: 148, height: 221 });
    expect(mobile.radius).toBe(12);
  });

  it('mirrors the phone poster slot in right-to-left layouts', () => {
    expect(
      predictPosterTarget({
        ...LAYOUT,
        viewportWidth: 390,
        viewportHeight: 844,
        mainLeft: 4,
        mainWidth: 382,
        contentTop: 12,
        gutter: 16,
        rtl: true,
      }).rect.left,
    ).toBe(222);
  });

  it('caps the hero height on tall screens', () => {
    expect(predictPosterTarget({ ...LAYOUT, viewportHeight: 2000 }).rect.top).toBe(343);
  });
});

describe('poster transitions', () => {
  it('holds the title skeleton for a minimum beat', () => {
    expect(skeletonRemainingMs(1000, 1000)).toBe(1000);
    expect(skeletonRemainingMs(1000, 1600)).toBe(400);
    expect(skeletonRemainingMs(1000, 2500)).toBe(0);
  });

  it('names destinations by media type and id', () => {
    expect(posterKey('movie', 12)).toBe('movie:12');
    expect(posterKey('tv', 12)).toBe('tv:12');
    expect(posterHref('movie', 12)).toBe('/title/movie/12');
    expect(posterHref('tv', 12)).toBe('/title/tv/12');
  });

  it('stores a source and only lands the title it belongs to', () => {
    const store = usePosterTransition.getState();
    store.handOff();
    expect(usePosterTransition.getState().handedOff).toBe(false);

    store.begin(source());
    expect(usePosterTransition.getState().source?.key).toBe('movie:12');
    expect(usePosterTransition.getState().target).toBeNull();
    expect(usePosterTransition.getState().handedOff).toBe(false);

    usePosterTransition.getState().land('movie:99', { rect: RECT, radius: 4 });
    expect(usePosterTransition.getState().target).toBeNull();

    const target = { rect: { ...RECT, left: 600, width: 220, height: 330 }, radius: 12 };
    usePosterTransition.getState().land('movie:12', target);
    expect(usePosterTransition.getState().target).toEqual(target);

    usePosterTransition.getState().handOff();
    expect(usePosterTransition.getState().handedOff).toBe(true);

    usePosterTransition.getState().finish();
    expect(usePosterTransition.getState().source).toBeNull();
    expect(usePosterTransition.getState().target).toBeNull();
    expect(usePosterTransition.getState().handedOff).toBe(false);
  });

  it('prefers the visible poster and falls back to the hero on phones', () => {
    const poster = withRect(document.createElement('div'), { ...RECT, left: 40, top: 120 });
    const stage = withRect(document.createElement('div'), {
      left: 0,
      top: 0,
      width: 800,
      height: 500,
    });
    poster.style.borderRadius = '9px';

    const desktop = measurePosterTarget(poster, stage, 'content');
    expect(desktop?.rect).toEqual({ left: 40, top: 120, width: 150, height: 225 });
    expect(desktop?.kind).toBe('content');

    const hidden = withRect(document.createElement('div'), {
      left: 0,
      top: 0,
      width: 0,
      height: 0,
    });
    const mobile = measurePosterTarget(hidden, stage, 'skeleton');
    expect(mobile?.rect).toEqual({ left: 0, top: 0, width: 800, height: 500 });
    expect(mobile?.kind).toBe('skeleton');
  });

  it('reads element geometry and radius safely', () => {
    const element = withRect(document.createElement('div'), RECT);
    const computed = vi.spyOn(window, 'getComputedStyle').mockReturnValue({
      borderTopLeftRadius: '7px',
    } as CSSStyleDeclaration);

    expect(rectOf(element)).toEqual(RECT);
    expect(radiusOf(element)).toBe(7);
    computed.mockRestore();
    expect(radiusOf(document.createElement('div'))).toBe(0);
    expect(measurePosterTarget(null, null, 'skeleton')).toBeNull();
  });

  it('collapses when the visitor asked for less motion', () => {
    expect(prefersReducedMotion()).toBe(false);

    const media = vi
      .spyOn(window, 'matchMedia')
      .mockReturnValue({ matches: true } as MediaQueryList);
    expect(prefersReducedMotion()).toBe(true);
    media.mockRestore();
  });

  it('moves the pressed poster into a holding layer and leaves a stand-in', () => {
    const card = document.createElement('div');
    const image = document.createElement('img');
    image.setAttribute('src', 'https://image.tmdb.org/t/p/w342/poster.jpg');
    image.className = 'poster';
    card.appendChild(image);
    document.body.appendChild(card);

    const held = holdPosterImage(image);
    expect(held).toBe(image);
    expect(image.isConnected).toBe(true);
    expect(image.parentElement?.getAttribute('aria-hidden')).toBe('true');

    const standIn = card.querySelector('img');
    expect(standIn).not.toBe(image);
    expect(standIn?.getAttribute('src')).toBeNull();

    expect(holdPosterImage(null)).toBeNull();

    document.body.replaceChildren();
  });
});
