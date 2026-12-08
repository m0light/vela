import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { animate } from 'motion/react';
import { initials } from '@/lib/utils/initials';
import {
  measurePosterTarget,
  usePosterTransition,
  type PosterRect,
  type PosterTargetKind,
} from '@/lib/transitions/poster-transition';

const TRAVEL_SECONDS = 0.45;
const SETTLE_SECONDS = 0.3;
const FADE_SECONDS = 0.18;
const WAIT_MS = 3000;
const EASE_OUT = [0.2, 0.8, 0.2, 1] as [number, number, number, number];

function initialStyle(rect: PosterRect, radius: number): React.CSSProperties {
  return {
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height,
    borderRadius: radius,
    willChange: 'left, top, width, height',
  };
}

/** Prediction and measurement agree closely enough to keep one smooth arc. */
function rectsAligned(a: PosterRect, b: PosterRect): boolean {
  return (
    Math.abs(a.left - b.left) < 1.5 &&
    Math.abs(a.top - b.top) < 1.5 &&
    Math.abs(a.width - b.width) < 1.5 &&
    Math.abs(a.height - b.height) < 1.5
  );
}

/**
 * Measures the destination poster once the title hero is on screen. The one
 * rAF waits for the shell to restore scroll position, so a card pressed while
 * the previous page was scrolled measures against the settled layout.
 *
 * `posterHidden` keeps the destination poster invisible while the clone is
 * still travelling, so the page never shows two copies of the same artwork.
 */
export function usePosterTransitionTarget(
  key: string,
  kind: PosterTargetKind,
): {
  posterRef: RefObject<HTMLDivElement | null>;
  stageRef: RefObject<HTMLElement | null>;
  posterHidden: boolean;
} {
  const posterRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLElement | null>(null);
  const posterHidden = usePosterTransition(
    (state) => state.source?.key === key && !state.handedOff,
  );

  useLayoutEffect(() => {
    if (usePosterTransition.getState().source?.key !== key) return;
    const frame = requestAnimationFrame(() => {
      const target = measurePosterTarget(posterRef.current, stageRef.current, kind);
      if (target) usePosterTransition.getState().land(key, target);
    });
    return () => cancelAnimationFrame(frame);
  }, [key, kind]);

  return { posterRef, stageRef, posterHidden };
}

/**
 * The pressed cover, snapped into a fixed layer on the click frame while the
 * router swaps pages underneath. Travel heads for a predicted hero slot right
 * away, then the measured slot pulls it into exact place for the handoff. The
 * layer lives in the shell, so it survives the lazy route and the detail
 * request.
 */
export function PosterTransitionLayer(): React.JSX.Element | null {
  const source = usePosterTransition((state) => state.source);
  const target = usePosterTransition((state) => state.target);
  const handOff = usePosterTransition((state) => state.handOff);
  const finish = usePosterTransition((state) => state.finish);
  const shieldRef = useRef<HTMLDivElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const imageRef = useRef<HTMLDivElement | null>(null);
  const travelRef = useRef<{ stop: () => void; finished: Promise<unknown> } | null>(null);

  // Move the already-decoded poster into the frame before paint. Building a new
  // <img> from the same URL makes the browser resolve and decode it again,
  // which can flash the flying frame empty for a frame or two.
  useLayoutEffect(() => {
    const host = imageRef.current;
    const image = source?.image;
    if (!host || !image) return;
    image.alt = '';
    image.draggable = false;
    image.className = 'h-full w-full object-cover';
    if (image.parentNode !== host) host.replaceChildren(image);
    return () => {
      if (image.parentNode === host) host.removeChild(image);
    };
  }, [source]);

  // Travel starts on the click frame toward the predicted hero slot, so the
  // poster is already moving while the lazy title route and its data resolve.
  // The skeleton is on screen underneath from that same frame; no full-screen
  // scrim is allowed to hide it while the poster flies.
  useLayoutEffect(() => {
    if (!source) return;
    const frame = frameRef.current;
    if (!frame) return;

    const travel = animate(
      frame,
      {
        left: source.predicted.rect.left,
        top: source.predicted.rect.top,
        width: source.predicted.rect.width,
        height: source.predicted.rect.height,
        borderRadius: source.predicted.radius,
      },
      { duration: TRAVEL_SECONDS, ease: EASE_OUT },
    );

    const stop = (): void => {
      travel.stop();
    };
    travelRef.current = { stop, finished: travel.finished };
    return () => {
      stop();
      travelRef.current = null;
    };
  }, [source]);

  // The route skeleton mounts immediately; land the poster on its slot and
  // release input. The detail request can then finish around a real poster
  // instead of behind an overlay.
  useLayoutEffect(() => {
    if (!source || target?.kind !== 'skeleton') return;
    const frame = frameRef.current;
    const shield = shieldRef.current;
    if (!frame || !shield) return;

    const travel = travelRef.current;
    let cancelled = false;
    const revealSkeleton = (): void => {
      if (cancelled) return;
      // The skeleton is meant to be seen and used while data loads; the clone
      // is pointer-events-none, so the layer no longer needs to capture input.
      shield.style.pointerEvents = 'none';
    };

    if (travel && rectsAligned(source.predicted.rect, target.rect)) {
      void travel.finished.then(revealSkeleton);
      return () => {
        cancelled = true;
      };
    }

    travel?.stop();
    travelRef.current = null;
    const settle = animate(
      frame,
      {
        left: target.rect.left,
        top: target.rect.top,
        width: target.rect.width,
        height: target.rect.height,
        borderRadius: target.radius,
      },
      { duration: SETTLE_SECONDS, ease: EASE_OUT },
    );
    void settle.finished.then(revealSkeleton);

    return () => {
      cancelled = true;
      settle.stop();
    };
  }, [source, target]);

  // The real hero mounts; hand the already-landed poster over to its measured
  // slot. Usually no motion is left, so this is a straight cross-dissolve.
  useLayoutEffect(() => {
    if (!source || target?.kind !== 'content') return;
    const frame = frameRef.current;
    if (!frame) return;

    const travel = travelRef.current;
    travelRef.current = null;
    let cancelled = false;

    const land = (): void => {
      if (cancelled) return;
      // The real poster is exactly under the clone now; let the page and the
      // clone cross-dissolve instead of hard-cutting between two bitmaps.
      handOff();
      const fade = animate(frame, { opacity: 0 }, { duration: FADE_SECONDS, ease: EASE_OUT });
      void fade.finished.then(() => {
        if (!cancelled) finish();
      });
    };

    if (travel && rectsAligned(source.predicted.rect, target.rect)) {
      void travel.finished.then(land);
      return () => {
        cancelled = true;
      };
    }

    const current = frame.getBoundingClientRect();
    if (
      rectsAligned(
        {
          left: current.left,
          top: current.top,
          width: current.width,
          height: current.height,
        },
        target.rect,
      )
    ) {
      travel?.stop();
      land();
      return () => {
        cancelled = true;
      };
    }

    travel?.stop();
    const settle = animate(
      frame,
      {
        left: target.rect.left,
        top: target.rect.top,
        width: target.rect.width,
        height: target.rect.height,
        borderRadius: target.radius,
      },
      { duration: SETTLE_SECONDS, ease: EASE_OUT },
    );
    void settle.finished.then(land);

    return () => {
      cancelled = true;
      settle.stop();
    };
  }, [source, target, handOff, finish]);

  // Safety net: if the title skeleton never mounts, release the poster instead
  // of leaving an invisible input shield over the app indefinitely.
  useEffect(() => {
    if (!source || target) return;
    const timer = window.setTimeout(() => {
      const frame = frameRef.current;
      if (frame) {
        animate(frame, { opacity: 0 }, { duration: FADE_SECONDS, ease: EASE_OUT });
      }
      window.setTimeout(finish, FADE_SECONDS * 1000);
    }, WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [source, target, finish]);

  // Leaving the destination before it arrives should not leave a poster
  // floating over an unrelated page. The hash changes immediately even while
  // the router is still resolving the lazy title route, which useLocation does
  // not reflect until the transition commits.
  useEffect(() => {
    if (!source) return;
    const expected = `#${source.href}`;
    const onHashChange = (): void => {
      if (window.location.hash !== expected) finish();
    };
    window.addEventListener('hashchange', onHashChange);
    window.addEventListener('popstate', onHashChange);
    return () => {
      window.removeEventListener('hashchange', onHashChange);
      window.removeEventListener('popstate', onHashChange);
    };
  }, [source, finish]);

  if (!source) return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-modal" aria-hidden="true">
      <div
        ref={shieldRef}
        className="pointer-events-auto absolute inset-0"
        style={{ opacity: 0 }}
      />
      <div
        ref={frameRef}
        className="pointer-events-none absolute overflow-hidden border border-media-border bg-gradient-to-br from-media-art via-media-art-deep to-media-surface shadow-pop"
        style={initialStyle(source.rect, source.radius)}
      >
        {source.image ? (
          <div ref={imageRef} className="absolute inset-0" />
        ) : (
          <span className="grid h-full w-full place-items-center px-4 text-center text-h2 font-bold text-media-ink/80">
            {initials(source.title)}
          </span>
        )}
        <span
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-media-surface/70 via-transparent to-transparent"
          aria-hidden="true"
        />
      </div>
    </div>
  );
}
