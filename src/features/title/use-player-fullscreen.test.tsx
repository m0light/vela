import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTestPlatform } from '@/test/render';
import { usePlayerFullscreen } from './use-player-fullscreen';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('usePlayerFullscreen', () => {
  it('uses the shell and never requests DOM fullscreen on Electron', () => {
    const setFullscreen = vi.fn().mockResolvedValue(undefined);
    const platform = {
      ...createTestPlatform(),
      kind: 'electron' as const,
      setFullscreen,
    };
    const request = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', {
      configurable: true,
      value: request,
    });

    const { result } = renderHook(() =>
      usePlayerFullscreen({ platform, elementRef: { current: null } }),
    );

    act(() => result.current.toggle());

    expect(setFullscreen).toHaveBeenCalledWith(true);
    expect(request).not.toHaveBeenCalled();
    expect(result.current.fullscreen).toBe(true);

    act(() => result.current.toggle());
    expect(setFullscreen).toHaveBeenLastCalledWith(false);
    expect(result.current.fullscreen).toBe(false);
  });

  it('uses DOM fullscreen in the web preview', () => {
    const platform = { ...createTestPlatform(), kind: 'web' as const };
    const request = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', {
      configurable: true,
      value: request,
    });
    const element = document.createElement('div');

    const { result } = renderHook(() =>
      usePlayerFullscreen({ platform, elementRef: { current: element } }),
    );

    act(() => result.current.toggle());

    expect(request).toHaveBeenCalled();
    expect(result.current.fullscreen).toBe(true);
  });

  it('clears the state when the browser rejects the request', async () => {
    const platform = { ...createTestPlatform(), kind: 'web' as const };
    Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', {
      configurable: true,
      value: vi.fn().mockRejectedValue(new Error('denied')),
    });
    const element = document.createElement('div');

    const { result } = renderHook(() =>
      usePlayerFullscreen({ platform, elementRef: { current: element } }),
    );

    await act(async () => {
      result.current.toggle();
    });

    expect(result.current.fullscreen).toBe(false);
  });
});
