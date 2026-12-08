import { parseSubtitleBytes } from './parse';
import type { SubtitleParseRequest, SubtitleParseResponse } from './parse-worker';
import type { SubtitleCue } from './types';

/**
 * Async subtitle parsing with a worker and a synchronous fallback.
 *
 * The worker is created lazily on the first downloaded track. If the runtime
 * has no `Worker` (tests, an old WebView) or the worker dies, parsing falls
 * back to the main thread so subtitles still appear.
 */

interface PendingParse {
  resolve: (cues: SubtitleCue[]) => void;
  reject: (error: Error) => void;
}

let worker: Worker | null = null;
let nextId = 0;
const pending = new Map<number, PendingParse>();

function retireWorker(error: Error): void {
  for (const entry of pending.values()) entry.reject(error);
  pending.clear();
  worker?.terminate();
  worker = null;
}

function ensureWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  if (worker) return worker;

  try {
    const created = new Worker(new URL('./parse-worker.ts', import.meta.url), { type: 'module' });
    created.addEventListener('message', (event: MessageEvent<SubtitleParseResponse>) => {
      const entry = pending.get(event.data.id);
      if (!entry) return;
      pending.delete(event.data.id);
      if (event.data.cues) entry.resolve(event.data.cues);
      else entry.reject(new Error(event.data.error ?? 'Subtitle parse failed'));
    });
    created.addEventListener('error', () =>
      retireWorker(new Error('Subtitle parse worker failed')),
    );
    worker = created;
    return created;
  } catch {
    return null;
  }
}

export async function parseSubtitleBytesAsync(
  bytes: Uint8Array,
  language?: string,
): Promise<SubtitleCue[]> {
  const instance = ensureWorker();
  if (!instance) return parseSubtitleBytes(bytes, language);

  const id = (nextId += 1);
  try {
    return await new Promise<SubtitleCue[]>((resolve, reject) => {
      pending.set(id, { resolve, reject });
      instance.postMessage({ id, bytes, language } satisfies SubtitleParseRequest);
    });
  } catch {
    // A broken worker must not cost the viewer subtitles.
    return parseSubtitleBytes(bytes, language);
  }
}
