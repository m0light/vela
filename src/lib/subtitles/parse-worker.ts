import { parseSubtitleBytes } from './parse';
import type { SubtitleCue } from './types';

/**
 * Subtitle parsing happens off the main thread. A 5,000-cue file takes tens of
 * milliseconds to decode and parse on desktop and several times that on a
 * phone; doing it while the video is starting is a visible hitch.
 */

export interface SubtitleParseRequest {
  id: number;
  bytes: Uint8Array;
  language?: string | undefined;
}

export interface SubtitleParseResponse {
  id: number;
  cues?: SubtitleCue[];
  error?: string;
}

interface WorkerScope {
  onmessage: ((event: MessageEvent<SubtitleParseRequest>) => void) | null;
  postMessage(message: SubtitleParseResponse): void;
}

const scope = self as unknown as WorkerScope;

scope.onmessage = (event: MessageEvent<SubtitleParseRequest>): void => {
  const { id, bytes, language } = event.data;
  try {
    scope.postMessage({ id, cues: parseSubtitleBytes(bytes, language) });
  } catch (error) {
    scope.postMessage({
      id,
      error: error instanceof Error ? error.message : 'Subtitle parse failed',
    });
  }
};
