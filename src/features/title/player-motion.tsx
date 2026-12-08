import { Maximize2, Minimize2, Pause, Play, Volume2, VolumeX, type LucideIcon } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';

import './player-motion.css';

/**
 * What the glyph does while the control around it is pressed. The intent is
 * carried as CSS custom properties so the `:active` rule in `player-motion.css`
 * applies it without JavaScript, pointer listeners or a re-render. `none` is a
 * decorative glyph: it carries identity values, so it does not move at all.
 */
export type PlayerPress = 'scale' | 'back' | 'forward' | 'rotate' | 'gear' | 'none';

type PressStyle = CSSProperties & {
  '--press-scale'?: string;
  '--press-x'?: string;
  '--press-rotate'?: string;
};

const PRESS_STYLES: Record<PlayerPress, PressStyle> = {
  scale: { '--press-scale': '0.88' },
  back: { '--press-scale': '0.86', '--press-x': '-2px' },
  forward: { '--press-scale': '0.86', '--press-x': '2px' },
  rotate: { '--press-scale': '0.86', '--press-rotate': '-45deg' },
  gear: { '--press-scale': '0.9', '--press-rotate': '-30deg' },
  // Identity values, because the `:active` rule applies its transform to every
  // frame and falls back to `0.88`: omitting the vars would still shrink a
  // decorative glyph. `none` has to resolve to a genuine no-op.
  none: { '--press-scale': '1' },
};

function pressStyle(press: PlayerPress): PressStyle {
  return PRESS_STYLES[press];
}

const GLYPH_MOTION = 'transition-[rotate,scale,opacity] duration-[var(--dur-base)] ease-spring';
const GLYPH_SHOWN = 'rotate-0 scale-100 opacity-100';
const GLYPH_HIDDEN: Record<'fade' | 'tilt' | 'spin', string> = {
  fade: 'scale-50 opacity-0',
  tilt: 'scale-50 -rotate-45 opacity-0',
  spin: 'scale-50 -rotate-90 opacity-0',
};

export interface PlayerIconFrameProps {
  press?: PlayerPress | undefined;
  /** Plays the one-off entrance pop, for overlays that appear without a swap. */
  pop?: boolean | undefined;
  className?: string | undefined;
  children: ReactNode;
}

/**
 * The press frame: a zero-line-height inline grid that owns the transform, so
 * pressing the control never changes its geometry or hit area.
 */
export function PlayerIconFrame({
  press = 'scale',
  pop = false,
  className,
  children,
}: PlayerIconFrameProps): React.JSX.Element {
  return (
    <span
      aria-hidden="true"
      className={`vela-player-icon${pop ? ' vela-icon-pop' : ''}${className ? ` ${className}` : ''}`}
      style={pressStyle(press)}
    >
      {children}
    </span>
  );
}

export interface PlayerIconProps {
  icon: LucideIcon;
  size: number;
  press?: PlayerPress | undefined;
  /** Glyph classes: colour, spacing, offsets — applied to the `<svg>`, not the frame. */
  className?: string | undefined;
  fill?: string | undefined;
  strokeWidth?: number | undefined;
  pop?: boolean | undefined;
}

/** One glyph in a press frame. */
export function PlayerIcon({
  icon: Icon,
  size,
  press,
  className,
  fill,
  strokeWidth,
  pop,
}: PlayerIconProps): React.JSX.Element {
  return (
    <PlayerIconFrame press={press} pop={pop}>
      <Icon
        size={size}
        className={className ?? ''}
        fill={fill ?? 'none'}
        strokeWidth={strokeWidth ?? 2}
      />
    </PlayerIconFrame>
  );
}

export interface PlayerIconSwapProps {
  first: LucideIcon;
  second: LucideIcon;
  active: boolean;
  size: number;
  mode?: 'fade' | 'tilt' | 'spin' | undefined;
  press?: PlayerPress | undefined;
  /**
   * Container classes on the press frame, not the glyphs: `.vela-player-icon`'s
   * unlayered transition wins over utility transitions on this element.
   */
  className?: string | undefined;
  fill?: string | undefined;
}

/**
 * Two meanings, both mounted, crossfaded by `data-state`. Keeping the outgoing
 * glyph mounted is what lets the swap animate instead of snapping.
 */
export function PlayerIconSwap({
  first: First,
  second: Second,
  active,
  size,
  mode = 'fade',
  press,
  className,
  fill,
}: PlayerIconSwapProps): React.JSX.Element {
  const hidden = GLYPH_HIDDEN[mode];
  return (
    <PlayerIconFrame press={press} className={className}>
      <span className="inline-grid place-items-center" data-state={active ? 'second' : 'first'}>
        <First
          size={size}
          fill={fill ?? 'none'}
          className={`col-start-1 row-start-1 ${GLYPH_MOTION} ${active ? hidden : GLYPH_SHOWN}`}
        />
        <Second
          size={size}
          fill={fill ?? 'none'}
          className={`col-start-1 row-start-1 ${GLYPH_MOTION} ${active ? GLYPH_SHOWN : hidden}`}
        />
      </span>
    </PlayerIconFrame>
  );
}

export interface PlayerStateIconProps {
  icon: LucideIcon;
  size: number;
  on: boolean;
  onRotation?: number | undefined;
  press?: PlayerPress | undefined;
  className?: string | undefined;
}

/** One glyph whose meaning is an orientation, such as a gear that half-turns when open. */
export function PlayerStateIcon({
  icon,
  size,
  on,
  onRotation = 0,
  press,
  className,
}: PlayerStateIconProps): React.JSX.Element {
  return (
    <span
      className="inline-grid place-items-center transition-transform duration-[var(--dur-slow)] ease-spring"
      style={{ transform: `rotate(${on ? onRotation : 0}deg)` }}
      data-state={on ? 'on' : 'off'}
    >
      <PlayerIcon icon={icon} size={size} press={press} className={className} />
    </span>
  );
}

export interface PlayerPlayPauseProps {
  playing: boolean;
  size: number;
  className?: string | undefined;
  fill?: string | undefined;
}

export function PlayerPlayPause({
  playing,
  size,
  className,
  fill = 'currentColor',
}: PlayerPlayPauseProps): React.JSX.Element {
  return (
    <PlayerIconSwap
      first={Play}
      second={Pause}
      active={playing}
      size={size}
      mode="tilt"
      className={className}
      fill={fill}
    />
  );
}

export interface PlayerVolumeIconProps {
  muted: boolean;
  size: number;
  className?: string | undefined;
}

export function PlayerVolumeIcon({
  muted,
  size,
  className,
}: PlayerVolumeIconProps): React.JSX.Element {
  return (
    <PlayerIconSwap
      first={Volume2}
      second={VolumeX}
      active={muted}
      size={size}
      mode="fade"
      className={className}
    />
  );
}

export interface PlayerFullscreenIconProps {
  fullscreen: boolean;
  size: number;
  className?: string | undefined;
}

export function PlayerFullscreenIcon({
  fullscreen,
  size,
  className,
}: PlayerFullscreenIconProps): React.JSX.Element {
  return (
    <PlayerIconSwap
      first={Maximize2}
      second={Minimize2}
      active={fullscreen}
      size={size}
      mode="tilt"
      className={className}
    />
  );
}
