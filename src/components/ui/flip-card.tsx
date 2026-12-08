import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import {
  animate,
  motion,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
  type MotionStyle,
  type MotionValue,
} from 'motion/react';

import { strings } from '@/lib/strings';

import './flip-card.css';

const SLOP = { fine: 4, coarse: 8 };
const TILT_SPRING = { stiffness: 240, damping: 24, mass: 0.6 };
const LIFT_SPRING = { stiffness: 320, damping: 26 };
const FLING = 0.16;
const HISTORY_MS = 90;

const clamp = (value: number, low: number, high: number): number =>
  Math.min(high, Math.max(low, value));
const snap = (degrees: number): number => Math.round(degrees / 180) * 180;
const isBack = (degrees: number): boolean => Math.abs(Math.round(degrees / 180)) % 2 === 1;

/** Numeric sizes become px; strings pass through so callers can use tokens. */
const cssLength = (value: number | string): string =>
  typeof value === 'number' ? `${value}px` : value;

interface Grip {
  id: number;
  x: number;
  y: number;
  base: number;
  moved: boolean;
  slop: number;
  span: number;
  hist: { t: number; v: number }[];
}

type RootStyle = CSSProperties & {
  '--fc-w': string;
  '--fc-h': string;
  '--fc-radius': string;
  '--fc-bg': string;
  '--fc-ink': string;
  '--fc-shadow': string;
  '--fc-shadow-o': number;
  '--fc-glare': number;
};

type RotorStyle = MotionStyle & {
  '--fc-gx': MotionValue<string>;
  '--fc-gy': MotionValue<string>;
  '--fc-sheen': MotionValue<number>;
};

export interface FlipCardProps {
  /** Content of the front face. */
  front?: ReactNode;
  /** Content of the back face. */
  back?: ReactNode;
  /** Controlled state: true shows the back. Omit it to let the card manage itself. */
  flipped?: boolean;
  defaultFlipped?: boolean;
  onFlipChange?: ((flipped: boolean) => void) | undefined;
  /** `y` turns the card sideways and drags horizontally; `x` turns it over the top. */
  axis?: 'x' | 'y';
  flipOnClick?: boolean;
  draggable?: boolean;
  /**
   * When false the card only follows the `flipped` prop: it drops the button
   * role and keyboard handling, and clicks or drags no longer flip it. Hover
   * tilt still works.
   */
  interactive?: boolean;
  /** Pixels of drag for a half turn. `0` uses the measured card size. */
  dragDistance?: number;
  tilt?: boolean;
  tiltMax?: number;
  glare?: boolean;
  glareOpacity?: number;
  hoverScale?: number;
  perspective?: number;
  stiffness?: number;
  damping?: number;
  /** Card width in px, or any CSS length (for example `100%`). */
  width?: number | string;
  /** Card height in px, or any CSS length (for example `100%`). */
  height?: number | string;
  /** Corner radius in px, or a CSS length such as `var(--radius-md)`. */
  radius?: number | string;
  background?: string;
  color?: string;
  shadow?: boolean;
  shadowColor?: string;
  shadowOpacity?: number;
  disabled?: boolean;
  /** Also stands down when Vela's in-app Reduce motion setting is on. */
  reduceMotion?: boolean;
  ariaLabel?: string;
  className?: string;
}

/**
 * React Bits FlipCard, ported to TypeScript and Vela's token contract.
 *
 * The 3D geometry, springs and pointer handling stay close to the source. All
 * colours, radii and durations default to design tokens, and both the OS
 * preference and the in-app Reduce motion setting collapse the movement.
 */
export function FlipCard({
  front = null,
  back = null,
  flipped,
  defaultFlipped = false,
  onFlipChange,
  axis = 'y',
  flipOnClick = true,
  draggable = true,
  interactive = true,
  dragDistance = 0,
  tilt = true,
  tiltMax = 12,
  glare = true,
  glareOpacity = 0.22,
  hoverScale = 1.03,
  perspective = 1100,
  stiffness = 170,
  damping = 20,
  width = 300,
  height = 400,
  radius = 'var(--radius-md)',
  background = 'var(--media-surface-raised)',
  color = 'var(--media-ink)',
  shadow = true,
  shadowColor = 'var(--media-surface-deep)',
  shadowOpacity = 0.45,
  disabled = false,
  reduceMotion = false,
  ariaLabel = strings.actions.flipCard,
  className = '',
}: FlipCardProps): React.JSX.Element {
  const prefersReducedMotion = useReducedMotion();
  const reduce = prefersReducedMotion || reduceMotion;
  const controlled = flipped !== undefined;
  const [inner, setInner] = useState(defaultFlipped);
  const [dragging, setDragging] = useState(false);
  const shown = controlled ? flipped : inner;
  const shownRef = useRef(shown);
  shownRef.current = shown;
  const rootRef = useRef<HTMLDivElement | null>(null);
  const grip = useRef<Grip | null>(null);
  const spin = useRef<{ stop: () => void } | null>(null);
  const target = useRef(shown ? 180 : 0);

  const turn = useMotionValue(shown ? 180 : 0);
  const tiltX = useSpring(0, TILT_SPRING);
  const tiltY = useSpring(0, TILT_SPRING);
  const lift = useSpring(1, LIFT_SPRING);
  const sheen = useSpring(0, LIFT_SPRING);
  const gx = useMotionValue(50);
  const gy = useMotionValue(50);

  const sumX = useTransform<number, number>([turn, tiltX], (values) => {
    const t = values[0] ?? 0;
    const x = values[1] ?? 0;
    return t + x;
  });
  const sumY = useTransform<number, number>([turn, tiltY], (values) => {
    const t = values[0] ?? 0;
    const y = values[1] ?? 0;
    return t + y;
  });
  const turnY = useMotionTemplate`perspective(${perspective}px) scale(${lift}) rotateX(${tiltX}deg) rotateY(${sumY}deg)`;
  const turnX = useMotionTemplate`perspective(${perspective}px) scale(${lift}) rotateY(${tiltY}deg) rotateX(${sumX}deg)`;
  const facing = useTransform(turn, (t) => Math.abs(Math.cos((t * Math.PI) / 180)));
  const spread = useTransform(facing, (f) => 0.08 + 0.92 * f);
  const shade = useTransform(facing, (f) => 0.1 + 0.9 * f * f);
  const gxPct = useMotionTemplate`${gx}%`;
  const gyPct = useMotionTemplate`${gy}%`;

  const settle = (to: number, velocity: number, instant: boolean): void => {
    spin.current?.stop();
    target.current = to;
    if (instant || reduce) turn.jump(to);
    else
      spin.current = animate(turn, to, {
        type: 'spring',
        stiffness,
        damping,
        velocity,
        restDelta: 0.05,
      });
    const next = isBack(to);
    if (next === shownRef.current) return;
    shownRef.current = next;
    if (!controlled) setInner(next);
    onFlipChange?.(next);
  };

  const flip = (instant: boolean): void => {
    const base = snap(turn.get());
    settle(isBack(base) ? base - 180 : base + 180, 0, instant);
  };

  const rest = (): void => {
    tiltX.set(0);
    tiltY.set(0);
    sheen.set(0);
    lift.set(1);
  };

  useEffect(() => {
    if (!controlled || isBack(target.current) === flipped) return;
    const base = target.current;
    spin.current?.stop();
    target.current = isBack(base) ? base - 180 : base + 180;
    if (reduce) turn.jump(target.current);
    else
      spin.current = animate(turn, target.current, {
        type: 'spring',
        stiffness,
        damping,
        restDelta: 0.05,
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flipped]);

  useEffect(() => () => spin.current?.stop(), []);

  useEffect(() => {
    if (disabled) rest();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [disabled]);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (!interactive || disabled || event.button !== 0 || grip.current) return;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is optional; dragging still works without it.
    }
    spin.current?.stop();
    const rect = event.currentTarget.getBoundingClientRect();
    grip.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      base: turn.get(),
      moved: false,
      slop: event.pointerType === 'touch' ? SLOP.coarse : SLOP.fine,
      span: dragDistance > 0 ? dragDistance : axis === 'x' ? rect.height || 400 : rect.width || 300,
      hist: [],
    };
    if (!reduce) lift.set(hoverScale);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const active = grip.current;
    if (active && active.id === event.pointerId) {
      const delta = axis === 'x' ? event.clientY - active.y : event.clientX - active.x;
      if (!active.moved) {
        if (Math.abs(delta) < active.slop || !draggable || reduce) return;
        active.moved = true;
        setDragging(true);
        tiltX.set(0);
        tiltY.set(0);
        sheen.set(0);
      }
      const degrees = active.base + (axis === 'x' ? -1 : 1) * (delta / active.span) * 180;
      turn.set(degrees);
      const now = performance.now();
      active.hist.push({ t: now, v: degrees });
      while (active.hist.length > 2 && now - (active.hist[0]?.t ?? now) > HISTORY_MS) {
        active.hist.shift();
      }
      return;
    }

    if (!tilt || reduce || disabled || event.pointerType === 'touch') return;
    const rect = event.currentTarget.getBoundingClientRect();
    const px = clamp((event.clientX - rect.left) / rect.width, 0, 1);
    const py = clamp((event.clientY - rect.top) / rect.height, 0, 1);
    tiltX.set((0.5 - py) * 2 * tiltMax);
    tiltY.set((px - 0.5) * 2 * tiltMax);
    gx.set(px * 100);
    gy.set(py * 100);
    sheen.set(1);
  };

  const release = (event: ReactPointerEvent<HTMLDivElement>, cancelled: boolean): void => {
    const active = grip.current;
    if (!active || active.id !== event.pointerId) return;
    grip.current = null;
    try {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    } catch {
      // The browser may have released capture already.
    }
    setDragging(false);
    if (event.pointerType === 'touch' || !rootRef.current?.matches(':hover')) rest();
    if (!active.moved) {
      if (!cancelled && flipOnClick) flip(false);
      else settle(target.current, 0, false);
      return;
    }

    const here = turn.get();
    let velocity = 0;
    const first = active.hist[0];
    const last = active.hist[active.hist.length - 1];
    if (!cancelled && first && last && last.t > first.t && performance.now() - last.t < 60) {
      velocity = ((last.v - first.v) / (last.t - first.t)) * 1000;
    }
    const to = cancelled
      ? snap(active.base)
      : clamp(snap(here + velocity * FLING), snap(here) - 180, snap(here) + 180);
    settle(to, velocity, false);
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (!interactive || disabled || (event.key !== 'Enter' && event.key !== ' ')) return;
    event.preventDefault();
    if (!event.repeat) flip(true);
  };

  const onClick = (event: ReactMouseEvent<HTMLDivElement>): void => {
    if (interactive && !disabled && event.detail === 0) flip(true);
  };

  const rotorStyle: RotorStyle = {
    transform: axis === 'x' ? turnX : turnY,
    '--fc-gx': gxPct,
    '--fc-gy': gyPct,
    '--fc-sheen': sheen,
  };

  const rootStyle: RootStyle = {
    '--fc-w': cssLength(width),
    '--fc-h': cssLength(height),
    '--fc-radius': cssLength(radius),
    '--fc-bg': background,
    '--fc-ink': color,
    '--fc-shadow': shadowColor,
    '--fc-shadow-o': shadowOpacity,
    '--fc-glare': glareOpacity,
  };

  return (
    <div
      ref={rootRef}
      role={interactive ? 'button' : undefined}
      tabIndex={interactive && !disabled ? 0 : undefined}
      aria-pressed={interactive ? shown : undefined}
      aria-label={interactive ? ariaLabel : undefined}
      aria-disabled={interactive && disabled ? true : undefined}
      className={`flip-card${className ? ` ${className}` : ''}`}
      data-axis={axis}
      data-draggable={interactive && draggable && !disabled && !reduce ? '' : undefined}
      data-dragging={dragging ? '' : undefined}
      data-disabled={disabled ? '' : undefined}
      data-static={interactive ? undefined : ''}
      data-fade={reduce ? (shown ? 'back' : 'front') : undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(event) => release(event, false)}
      onPointerCancel={(event) => release(event, true)}
      onLostPointerCapture={(event) => release(event, true)}
      onPointerEnter={(event) => {
        if (!reduce && !disabled && event.pointerType !== 'touch') lift.set(hoverScale);
      }}
      onPointerLeave={() => {
        if (!grip.current) rest();
      }}
      onKeyDown={onKeyDown}
      onClick={onClick}
      onDragStart={(event) => event.preventDefault()}
      style={rootStyle}
    >
      {shadow ? (
        <motion.span
          className="flip-card__shadow"
          aria-hidden="true"
          style={
            axis === 'x' ? { scaleY: spread, opacity: shade } : { scaleX: spread, opacity: shade }
          }
        />
      ) : null}
      <motion.div className="flip-card__rotor" style={reduce ? {} : rotorStyle}>
        <div className="flip-card__face flip-card__face--front" aria-hidden={shown} inert={shown}>
          {front}
          {glare ? <span className="flip-card__glare" aria-hidden="true" /> : null}
        </div>
        <div className="flip-card__face flip-card__face--back" aria-hidden={!shown} inert={!shown}>
          {back}
          {glare ? <span className="flip-card__glare" aria-hidden="true" /> : null}
        </div>
      </motion.div>
    </div>
  );
}
