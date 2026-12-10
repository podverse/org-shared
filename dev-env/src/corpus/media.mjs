import { deflateSync } from 'node:zlib';

/** Length of the one shared enclosure, in seconds. Every item duration uses this. */
export const ENCLOSURE_DURATION_SECONDS = 4;

const TONE_SAMPLE_RATE = 44100;
const TONE_FREQUENCY_HZ = 440;
const TONE_AMPLITUDE = 6000;

function buildAudibleWav() {
  const samples = ENCLOSURE_DURATION_SECONDS * TONE_SAMPLE_RATE;
  const dataLength = samples * 2;
  const buffer = Buffer.alloc(44 + dataLength);
  buffer.write('RIFF', 0, 'ascii');
  buffer.writeUInt32LE(36 + dataLength, 4);
  buffer.write('WAVE', 8, 'ascii');
  buffer.write('fmt ', 12, 'ascii');
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(TONE_SAMPLE_RATE, 24);
  buffer.writeUInt32LE(TONE_SAMPLE_RATE * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36, 'ascii');
  buffer.writeUInt32LE(dataLength, 40);
  for (let index = 0; index < samples; index += 1) {
    const sample = Math.round(
      Math.sin((2 * Math.PI * TONE_FREQUENCY_HZ * index) / TONE_SAMPLE_RATE) * TONE_AMPLITUDE
    );
    buffer.writeInt16LE(sample, 44 + index * 2);
  }
  return buffer;
}

const enclosureWav = buildAudibleWav();

/** Byte length of {@link audibleWav}, written into RSS and directory enclosures. */
export const ENCLOSURE_LENGTH_BYTES = enclosureWav.length;

/** A short audible 16-bit mono WAV. Every enclosure in the corpus points at one copy of this file. */
export function audibleWav() {
  return enclosureWav;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

/** A square PNG with a two-color diagonal split, so each feed's artwork is visibly distinct. */
export function artworkPng(size, [r1, g1, b1], [r2, g2, b2]) {
  const rowLength = 1 + size * 3;
  const raw = Buffer.alloc(rowLength * size);
  for (let y = 0; y < size; y += 1) {
    const rowStart = y * rowLength;
    raw[rowStart] = 0;
    for (let x = 0; x < size; x += 1) {
      const offset = rowStart + 1 + x * 3;
      const first = x + y < size;
      raw[offset] = first ? r1 : r2;
      raw[offset + 1] = first ? g1 : g2;
      raw[offset + 2] = first ? b1 : b2;
    }
  }

  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 2;
  header[10] = 0;
  header[11] = 0;
  header[12] = 0;

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}
