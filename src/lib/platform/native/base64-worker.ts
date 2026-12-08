/**
 * Decodes the bridge's base64 segment bodies off the main thread.
 *
 * `VelaNative.http` answers binary bodies as base64 because Capacitor's bridge
 * is JSON-only. Decoding a segment is a few milliseconds on desktop and tens
 * of milliseconds on a phone; doing it for every segment lands as a periodic
 * hitch in the middle of playback. The string still crosses into the worker,
 * but the byte buffer comes back as a transferable.
 */

export interface Base64DecodeRequest {
  id: number;
  value: string;
}

export interface Base64DecodeResponse {
  id: number;
  buffer?: ArrayBuffer;
  error?: string;
}

interface WorkerScope {
  onmessage: ((event: MessageEvent<Base64DecodeRequest>) => void) | null;
  postMessage(message: Base64DecodeResponse, transfer?: Transferable[]): void;
}

const scope = self as unknown as WorkerScope;

scope.onmessage = (event: MessageEvent<Base64DecodeRequest>): void => {
  const { id, value } = event.data;
  try {
    const binary = atob(value);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
    scope.postMessage({ id, buffer: bytes.buffer }, [bytes.buffer]);
  } catch (error) {
    scope.postMessage({
      id,
      error: error instanceof Error ? error.message : 'Base64 decode failed',
    });
  }
};
