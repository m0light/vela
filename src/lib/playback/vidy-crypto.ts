/**
 * Decoder for Vidy's `/sources` payloads.
 *
 * Vidy answers with a base64 body encrypted by a small counter-mode stream
 * cipher. The key stream is derived from a short-lived seed (fetched from
 * `/seed`) and the TMDB id; the plaintext starts with the ASCII marker `mvm1`.
 * This module is a faithful port of the decoder the player ships, kept free of
 * DOM and network access so it can be tested against a captured payload.
 */

const MAGIC = new TextEncoder().encode('mvm1');
const SLOTS = 61;

/** MurmurHash3 finaliser, matching the player's `m()`. */
function finalise(value: number): number {
  let mixed = value >>> 0;
  mixed ^= mixed >>> 16;
  mixed = Math.imul(mixed, 2246822507) >>> 0;
  mixed ^= mixed >>> 13;
  mixed = Math.imul(mixed, 3266489909) >>> 0;
  mixed ^= mixed >>> 16;
  return mixed >>> 0;
}

function rotateLeft(value: number, shift: number): number {
  const rotated = value >>> 0;
  const amount = shift & 31;
  if (amount === 0) return rotated;
  return ((rotated << amount) | (rotated >>> (32 - amount))) >>> 0;
}

function base64Bytes(value: string): Uint8Array {
  const normalised = value
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(value.length / 4) * 4, '=');
  const binary = atob(normalised);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

interface CipherState {
  /** Sparse on purpose: `index in slots` drives the generator. */
  slots: (number | undefined)[];
  accumulator: number;
}

function initialState(seed: string, mediaId: number): CipherState {
  if (seed.length === 0) throw new Error('A seed is required to decode this stream');

  const slots: (number | undefined)[] = new Array(SLOTS);
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    hash = Math.imul(hash ^ seed.charCodeAt(index), 16777619) >>> 0;
  }

  let value = finalise(finalise(hash) ^ finalise((mediaId >>> 0) ^ 2654435769)) >>> 0;
  // `index * (index + 1)` is always even, so the player's constant-fill
  // branch never runs: all eight warm-up words seed the sparse table.
  for (let index = 0; index < 8; index += 1) {
    const slot = value % SLOTS;
    value = rotateLeft((value + 2654435769) >>> 0, 7 + (7 & index));
    slots[slot] = (value ^ finalise(value)) >>> 0;
    value = finalise((value + slot) >>> 0);
  }

  return { slots, accumulator: finalise(2779096485 ^ value) >>> 0 };
}

/** One 32-bit key-stream word, advancing the state like the player's `next()`. */
function nextWord(state: CipherState, counter: number): number {
  const slots = state.slots;
  const previous = state.accumulator;
  const slot = previous % SLOTS;
  const missingMask = 0 - Number(slot in slots);
  const slotValue = (slots[slot] ?? 0) >>> 0;
  const mixed = (slotValue ^ Math.imul(2654435769, counter + 1)) >>> 0;
  let word = (((previous ^ mixed) >>> 0) | (previous & mixed & missingMask)) >>> 0;

  word =
    rotateLeft((word + previous) >>> 0, 31 & slot) ^ rotateLeft(previous, 31 & Math.imul(slot, 7));
  state.accumulator = finalise(((word >>> 0) + 2654435769) >>> 0);
  slots[slot] = state.accumulator;
  return state.accumulator;
}

function keyStream(length: number, seed: string, mediaId: number): Uint8Array {
  const state = initialState(seed, mediaId);
  const stream = new Uint8Array(length);
  let offset = 0;
  let counter = 0;

  while (offset < length) {
    const word = nextWord(state, counter);
    counter += 1;
    stream[offset] = word & 0xff;
    offset += 1;
    if (offset < length) stream[offset] = (word >>> 8) & 0xff;
    offset += 1;
    if (offset < length) stream[offset] = (word >>> 16) & 0xff;
    offset += 1;
    if (offset < length) stream[offset] = (word >>> 24) & 0xff;
    offset += 1;
  }

  return stream;
}

export function decryptVidyPayload(payload: string, seed: string, mediaId: number): string {
  if (!Number.isInteger(mediaId) || mediaId <= 0) {
    throw new Error('A valid media id is required to decode this stream');
  }

  const encrypted = base64Bytes(payload.trim());
  if (encrypted.length <= MAGIC.length) throw new Error('The stream payload is empty');

  const stream = keyStream(encrypted.length, seed, mediaId);
  for (let index = 0; index < encrypted.length; index += 1) {
    encrypted[index] = (encrypted[index] ?? 0) ^ (stream[index] ?? 0);
  }

  for (let index = 0; index < MAGIC.length; index += 1) {
    if (encrypted[index] !== MAGIC[index]) {
      throw new Error('The stream payload could not be decoded');
    }
  }

  return new TextDecoder().decode(encrypted.subarray(MAGIC.length));
}
