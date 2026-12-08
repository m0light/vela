import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  handleBack,
  installBackHandlerBridge,
  pushBackHandler,
  useBackHandler,
} from './use-back-handler';

afterEach(() => {
  delete window.__velaHandleBack;
});

describe('back handler stack', () => {
  it('runs the most recently registered handler only', () => {
    const calls: string[] = [];
    const removeFirst = pushBackHandler(() => calls.push('first'));
    const removeSecond = pushBackHandler(() => calls.push('second'));

    expect(handleBack()).toBe(true);
    expect(calls).toEqual(['second']);

    removeSecond();
    expect(handleBack()).toBe(true);
    expect(calls).toEqual(['second', 'first']);

    removeFirst();
    expect(handleBack()).toBe(false);
  });

  it('keeps the stack usable after a middle handler unregisters', () => {
    const calls: string[] = [];
    const removeFirst = pushBackHandler(() => calls.push('first'));
    const removeMiddle = pushBackHandler(() => calls.push('middle'));
    const removeLast = pushBackHandler(() => calls.push('last'));

    removeMiddle();
    expect(handleBack()).toBe(true);
    expect(calls).toEqual(['last']);
    removeLast();
    removeFirst();
  });

  it('exposes the stack to the Android shell and cleans it up', () => {
    const cleanup = installBackHandlerBridge();
    expect(window.__velaHandleBack).toBe(handleBack);

    cleanup();
    expect(window.__velaHandleBack).toBeUndefined();
  });
});

describe('useBackHandler', () => {
  it('handles back only while active', () => {
    const onBack = vi.fn();
    const { rerender } = renderHook(
      ({ active }: { active: boolean }) => useBackHandler(active, onBack),
      { initialProps: { active: false } },
    );

    expect(handleBack()).toBe(false);

    rerender({ active: true });
    expect(handleBack()).toBe(true);
    expect(onBack).toHaveBeenCalledTimes(1);

    rerender({ active: false });
    expect(handleBack()).toBe(false);
  });

  it('uses the latest closure without changing its place in the stack', () => {
    const calls: string[] = [];
    const { rerender } = renderHook(
      ({ label }: { label: string }) => useBackHandler(true, () => calls.push(label)),
      { initialProps: { label: 'first' } },
    );

    rerender({ label: 'second' });
    expect(handleBack()).toBe(true);
    expect(calls).toEqual(['second']);
  });

  it('removes its handler on unmount', () => {
    const onBack = vi.fn();
    const { unmount } = renderHook(() => useBackHandler(true, onBack));

    unmount();
    expect(handleBack()).toBe(false);
  });
});
