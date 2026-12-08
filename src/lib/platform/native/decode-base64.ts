import type { Base64DecodeRequest, Base64DecodeResponse } from './base64-worker';

/**
 * Base64 decoding for the native HTTP bridge.
 *
 * Small values (playlists, keys, subtitle files) stay synchronous; segment
 * bodies go through a worker so the decode does not block the video surface.
 * Any worker failure falls back to the synchronous decoder, so a bridge
 * response is never lost because of an unsupported runtime.
 */

/** Below this size the postMessage round trip costs more than the decode. */
const WORKER_THRESHOLD = 32 * 1024;

interface PendingDecode {
  resolve: (bytes: Uint8Array) => void;
  reject: (error: Error) => void;
}

let worker: Worker | null = null;
let nextId = 0;
const pending = new Map<number, PendingDecode>();

export function decodeBase64Sync(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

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
    const created = new Worker(new URL('./base64-worker.ts', import.meta.url), { type: 'module' });
    created.addEventListener('message', (event: MessageEvent<Base64DecodeResponse>) => {
      const entry = pending.get(event.data.id);
      if (!entry) return;
      pending.delete(event.data.id);
      if (event.data.buffer) entry.resolve(new Uint8Array(event.data.buffer));
      else entry.reject(new Error(event.data.error ?? 'Base64 decode failed'));
    });
    created.addEventListener('error', () => retireWorker(new Error('Base64 worker failed')));
    worker = created;
    return created;
  } catch {
    return null;
  }
}

export async function decodeBase64(value: string): Promise<Uint8Array> {
  if (value.length < WORKER_THRESHOLD) return decodeBase64Sync(value);

  const instance = ensureWorker();
  if (!instance) return decodeBase64Sync(value);

  const id = (nextId += 1);
  try {
    return await new Promise<Uint8Array>((resolve, reject) => {
      pending.set(id, { resolve, reject });
      instance.postMessage({ id, value } satisfies Base64DecodeRequest);
    });
  } catch {
    // A dead worker must not break segment loading.
    return decodeBase64Sync(value);
  }
}
