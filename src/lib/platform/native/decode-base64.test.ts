import { describe, expect, it } from 'vitest';
import { decodeBase64, decodeBase64Sync } from './decode-base64';

function encode(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

describe('decodeBase64', () => {
  it('decodes small bodies synchronously', async () => {
    const bytes = new Uint8Array([0, 1, 2, 127, 128, 255]);
    const encoded = encode(bytes);

    expect(decodeBase64Sync(encoded)).toEqual(bytes);
    expect(await decodeBase64(encoded)).toEqual(bytes);
  });

  it('falls back to the same bytes when no worker is available', async () => {
    const bytes = new Uint8Array(64 * 1024);
    for (let index = 0; index < bytes.length; index += 1) bytes[index] = index % 251;

    expect(await decodeBase64(encode(bytes))).toEqual(bytes);
  });
});
