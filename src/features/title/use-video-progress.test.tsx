import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useVideoProgress } from './use-video-progress';

function fakeVideo(duration: number): {
  video: HTMLVideoElement;
  seek: (seconds: number) => void;
  setBuffered: (ranges: Array<{ start: number; end: number }>) => void;
} {
  const video = document.createElement('video');
  let time = 0;
  let ranges: Array<{ start: number; end: number }> = [];

  Object.defineProperty(video, 'duration', { configurable: true, get: () => duration });
  Object.defineProperty(video, 'currentTime', {
    configurable: true,
    get: () => time,
    set: (value: number) => {
      time = value;
    },
  });
  Object.defineProperty(video, 'buffered', {
    configurable: true,
    get: () => ({
      length: ranges.length,
      start: (index: number) => ranges[index]?.start ?? 0,
      end: (index: number) => ranges[index]?.end ?? 0,
    }),
  });

  return {
    video,
    seek: (seconds) => {
      time = seconds;
    },
    setBuffered: (next) => {
      ranges = next;
    },
  };
}

function timeUpdate(video: HTMLVideoElement): void {
  act(() => {
    video.dispatchEvent(new Event('timeupdate'));
  });
}

describe('useVideoProgress', () => {
  it('ignores time updates while the controls are hidden and resyncs on reveal', () => {
    const { video, seek } = fakeVideo(600);
    const videoRef = { current: video };
    const view = renderHook(
      ({ active }: { active: boolean }) => useVideoProgress(videoRef, active),
      { initialProps: { active: true } },
    );

    expect(view.result.current.duration).toBe(600);

    seek(12);
    timeUpdate(video);
    expect(view.result.current.current).toBe(12);

    view.rerender({ active: false });
    seek(24);
    timeUpdate(video);
    expect(view.result.current.current).toBe(12);

    view.rerender({ active: true });
    expect(view.result.current.current).toBe(24);
  });

  it('reports buffered ranges as fractions of the duration', () => {
    const { video, setBuffered } = fakeVideo(600);
    const videoRef = { current: video };
    const view = renderHook(
      ({ active }: { active: boolean }) => useVideoProgress(videoRef, active),
      { initialProps: { active: true } },
    );

    setBuffered([
      { start: 0, end: 60 },
      { start: 300, end: 360 },
    ]);
    timeUpdate(video);

    expect(view.result.current.buffered).toEqual([
      { start: 0, end: 0.1 },
      { start: 0.5, end: 0.6 },
    ]);
  });
});
