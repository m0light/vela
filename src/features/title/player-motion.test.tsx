import { Pause, Play, Settings2 } from 'lucide-react';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PlayerIcon, PlayerIconSwap, PlayerStateIcon } from './player-motion';

describe('player-motion', () => {
  it('renders the glyph hidden from assistive tech and carries the press intent', () => {
    const { container } = render(<PlayerIcon icon={Play} size={17} press="forward" />);
    const frame = container.querySelector('.vela-player-icon') as HTMLElement;

    expect(frame).toHaveAttribute('aria-hidden', 'true');
    expect(frame.style.getPropertyValue('--press-x')).toBe('2px');

    const svg = frame.querySelector('svg') as SVGSVGElement;
    expect(svg).toHaveAttribute('width', '17');
    expect(svg).toHaveAttribute('fill', 'none');
  });

  it('leaves a decorative glyph alone while its control is pressed', () => {
    const { container } = render(<PlayerIcon icon={Play} size={17} press="none" />);
    const frame = container.querySelector('.vela-player-icon') as HTMLElement;

    expect(frame.style.getPropertyValue('--press-scale')).toBe('1');
    expect(frame.style.getPropertyValue('--press-x')).toBe('');
    expect(frame.style.getPropertyValue('--press-rotate')).toBe('');
  });

  it('keeps both meanings mounted and reports which one is showing', () => {
    const { container, rerender } = render(
      <PlayerIconSwap first={Play} second={Pause} active={false} size={19} />,
    );
    const swap = container.querySelector('[data-state]') as HTMLElement;

    expect(swap).toHaveAttribute('data-state', 'first');
    expect(swap.querySelectorAll('svg')).toHaveLength(2);

    rerender(<PlayerIconSwap first={Play} second={Pause} active size={19} />);
    expect(container.querySelector('[data-state]')).toHaveAttribute('data-state', 'second');
  });

  it('turns a state icon around the press frame', () => {
    const { container, rerender } = render(
      <PlayerStateIcon icon={Settings2} size={16} on={false} />,
    );
    const state = container.querySelector('[data-state]') as HTMLElement;

    expect(state.style.transform).toBe('rotate(0deg)');
    expect(state.querySelector('.vela-player-icon')).not.toBeNull();

    rerender(<PlayerStateIcon icon={Settings2} size={16} on onRotation={90} />);
    expect(container.querySelector('[data-state]')).toHaveStyle({ transform: 'rotate(90deg)' });
  });
});
