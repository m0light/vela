import { readFile } from 'node:fs/promises';

const payload = JSON.parse(await readFile(process.argv[2], 'utf8'));
const base64Bytes = (value) => {
  const binary = Buffer.from(value.replace(/\s+/g, ''), 'base64');
  return new Uint8Array(binary);
};
const bytes = await fetch(payload.vs.wasm_url, {
  headers: {
    Referer: 'https://stellarconductornexus.com/',
    Origin: 'https://stellarconductornexus.com',
  },
}).then(async (response) => {
  console.log('wasm status', response.status, response.headers.get('content-type'));
  return new Uint8Array(await response.arrayBuffer());
});
const module = await WebAssembly.compile(bytes);
const instance = await WebAssembly.instantiate(module, {});
const exports = instance.exports;
const encoded = base64Bytes(payload.data.stream_urls);
const pointer = exports.alloc(encoded.length);
new Uint8Array(exports.memory.buffer, pointer, encoded.length).set(encoded);
const length = exports.decrypt(pointer, encoded.length);
console.log('length', length);
const plain = new TextDecoder().decode(
  new Uint8Array(exports.memory.buffer, pointer + 12, length),
);
console.log(plain);
