import type { RgbaImage } from "./mat-synth";

const ZIGZAG = [
  0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28, 35,
  42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63,
];

const Y_QUANT = [
  16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80,
  62, 18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98,
  112, 100, 103, 99,
];

const C_QUANT = [
  17, 18, 24, 47, 99, 99, 99, 99, 18, 21, 26, 66, 99, 99, 99, 99, 24, 26, 56, 99, 99, 99, 99, 99, 47, 66, 99, 99, 99, 99, 99,
  99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99,
  99, 99,
];

const DC_LUMA_BITS = [0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0];
const DC_LUMA_VAL = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const AC_LUMA_BITS = [0, 2, 1, 3, 3, 2, 4, 3, 5, 5, 4, 4, 0, 0, 1, 0x7d];
const AC_LUMA_VAL = [
  0x01, 0x02, 0x03, 0x00, 0x04, 0x11, 0x05, 0x12, 0x21, 0x31, 0x41, 0x06, 0x13, 0x51, 0x61, 0x07, 0x22, 0x71, 0x14, 0x32,
  0x81, 0x91, 0xa1, 0x08, 0x23, 0x42, 0xb1, 0xc1, 0x15, 0x52, 0xd1, 0xf0, 0x24, 0x33, 0x62, 0x72, 0x82, 0x09, 0x0a, 0x16,
  0x17, 0x18, 0x19, 0x1a, 0x25, 0x26, 0x27, 0x28, 0x29, 0x2a, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3a, 0x43, 0x44, 0x45,
  0x46, 0x47, 0x48, 0x49, 0x4a, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x59, 0x5a, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68, 0x69,
  0x6a, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79, 0x7a, 0x83, 0x84, 0x85, 0x86, 0x87, 0x88, 0x89, 0x8a, 0x92, 0x93, 0x94,
  0x95, 0x96, 0x97, 0x98, 0x99, 0x9a, 0xa2, 0xa3, 0xa4, 0xa5, 0xa6, 0xa7, 0xa8, 0xa9, 0xaa, 0xb2, 0xb3, 0xb4, 0xb5, 0xb6,
  0xb7, 0xb8, 0xb9, 0xba, 0xc2, 0xc3, 0xc4, 0xc5, 0xc6, 0xc7, 0xc8, 0xc9, 0xca, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7, 0xd8,
  0xd9, 0xda, 0xe1, 0xe2, 0xe3, 0xe4, 0xe5, 0xe6, 0xe7, 0xe8, 0xe9, 0xea, 0xf1, 0xf2, 0xf3, 0xf4, 0xf5, 0xf6, 0xf7, 0xf8,
  0xf9, 0xfa,
];
const DC_CHROMA_BITS = [0, 3, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0];
const DC_CHROMA_VAL = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const AC_CHROMA_BITS = [0, 2, 1, 2, 4, 4, 3, 4, 7, 5, 4, 4, 0, 1, 2, 0x77];
const AC_CHROMA_VAL = [
  0x00, 0x01, 0x02, 0x03, 0x11, 0x04, 0x05, 0x21, 0x31, 0x06, 0x12, 0x41, 0x51, 0x07, 0x61, 0x71, 0x13, 0x22, 0x32, 0x81,
  0x08, 0x14, 0x42, 0x91, 0xa1, 0xb1, 0xc1, 0x09, 0x23, 0x33, 0x52, 0xf0, 0x15, 0x62, 0x72, 0xd1, 0x0a, 0x16, 0x24, 0x34,
  0xe1, 0x25, 0xf1, 0x17, 0x18, 0x19, 0x1a, 0x26, 0x27, 0x28, 0x29, 0x2a, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3a, 0x43, 0x44,
  0x45, 0x46, 0x47, 0x48, 0x49, 0x4a, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x59, 0x5a, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68,
  0x69, 0x6a, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79, 0x7a, 0x82, 0x83, 0x84, 0x85, 0x86, 0x87, 0x88, 0x89, 0x8a, 0x92,
  0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9a, 0xa2, 0xa3, 0xa4, 0xa5, 0xa6, 0xa7, 0xa8, 0xa9, 0xaa, 0xb2, 0xb3, 0xb4,
  0xb5, 0xb6, 0xb7, 0xb8, 0xb9, 0xba, 0xc2, 0xc3, 0xc4, 0xc5, 0xc6, 0xc7, 0xc8, 0xc9, 0xca, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6,
  0xd7, 0xd8, 0xd9, 0xda, 0xe2, 0xe3, 0xe4, 0xe5, 0xe6, 0xe7, 0xe8, 0xe9, 0xea, 0xf2, 0xf3, 0xf4, 0xf5, 0xf6, 0xf7, 0xf8,
  0xf9, 0xfa,
];

function scaleTable(table: number[], quality: number): number[] {
  const q = Math.max(1, Math.min(100, quality));
  const scale = q < 50 ? 5000 / q : 200 - q * 2;
  return table.map((value) => Math.max(1, Math.min(255, Math.floor((value * scale + 50) / 100))));
}

function huffman(bits: number[], values: number[]): { code: number[]; size: number[] } {
  const code = new Array<number>(256).fill(0);
  const size = new Array<number>(256).fill(0);
  let next = 0;
  let index = 0;
  for (let length = 1; length <= 16; length++) {
    for (let count = 0; count < bits[length - 1]!; count++) {
      const symbol = values[index++]!;
      code[symbol] = next;
      size[symbol] = length;
      next += 1;
    }
    next <<= 1;
  }
  return { code, size };
}

class BitWriter {
  private bytes: number[] = [];
  private buffer = 0;
  private bits = 0;

  write(code: number, size: number): void {
    this.buffer = (this.buffer << size) | code;
    this.bits += size;
    while (this.bits >= 8) {
      this.bits -= 8;
      const value = (this.buffer >> this.bits) & 0xff;
      this.bytes.push(value);
      if (value === 0xff) this.bytes.push(0);
    }
  }

  finish(): number[] {
    if (this.bits > 0) this.write((1 << (8 - this.bits)) - 1, 8 - this.bits);
    return this.bytes;
  }
}

function dct(block: Float64Array): Float64Array {
  const out = new Float64Array(64);
  for (let v = 0; v < 8; v++) {
    for (let u = 0; u < 8; u++) {
      let sum = 0;
      for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 8; x++) {
          sum +=
            block[y * 8 + x]! *
            Math.cos(((2 * x + 1) * u * Math.PI) / 16) *
            Math.cos(((2 * y + 1) * v * Math.PI) / 16);
        }
      }
      const cu = u === 0 ? Math.SQRT1_2 : 1;
      const cv = v === 0 ? Math.SQRT1_2 : 1;
      out[v * 8 + u] = 0.25 * cu * cv * sum;
    }
  }
  return out;
}

function category(value: number): number {
  let abs = Math.abs(value);
  let size = 0;
  while (abs) {
    size += 1;
    abs >>= 1;
  }
  return size;
}

function bitsOf(value: number, size: number): number {
  return value >= 0 ? value : value + (1 << size) - 1;
}

function writeBlock(
  writer: BitWriter,
  block: Float64Array,
  quant: number[],
  dcTable: { code: number[]; size: number[] },
  acTable: { code: number[]; size: number[] },
  previousDc: number,
): number {
  const coeff = dct(block);
  const quantized = new Int16Array(64);
  for (let i = 0; i < 64; i++) quantized[i] = Math.round(coeff[i]! / quant[i]!);
  const dc = quantized[0]!;
  const diff = dc - previousDc;
  const dcSize = category(diff);
  writer.write(dcTable.code[dcSize]!, dcTable.size[dcSize]!);
  if (dcSize) writer.write(bitsOf(diff, dcSize), dcSize);
  let zeros = 0;
  for (let i = 1; i < 64; i++) {
    const value = quantized[ZIGZAG[i]!]!;
    if (value === 0) {
      zeros += 1;
      continue;
    }
    while (zeros > 15) {
      writer.write(acTable.code[0xf0]!, acTable.size[0xf0]!);
      zeros -= 16;
    }
    const size = category(value);
    const symbol = (zeros << 4) | size;
    writer.write(acTable.code[symbol]!, acTable.size[symbol]!);
    writer.write(bitsOf(value, size), size);
    zeros = 0;
  }
  if (zeros > 0) writer.write(acTable.code[0]!, acTable.size[0]!);
  return dc;
}

function marker(out: number[], code: number, payload: number[]): void {
  out.push(0xff, code, (payload.length + 2) >> 8, (payload.length + 2) & 0xff, ...payload);
}

/** Baseline JPEG for the mock camera. No external encoder and no stock photo. */
export function encodeJpeg(image: RgbaImage, quality = 78): Uint8Array {
  const yTable = scaleTable(Y_QUANT, quality);
  const cTable = scaleTable(C_QUANT, quality);
  const dcY = huffman(DC_LUMA_BITS, DC_LUMA_VAL);
  const acY = huffman(AC_LUMA_BITS, AC_LUMA_VAL);
  const dcC = huffman(DC_CHROMA_BITS, DC_CHROMA_VAL);
  const acC = huffman(AC_CHROMA_BITS, AC_CHROMA_VAL);
  const width = image.width;
  const height = image.height;
  const yPlane = new Float64Array(width * height);
  const cbPlane = new Float64Array(width * height);
  const crPlane = new Float64Array(width * height);
  for (let i = 0, p = 0; i < image.data.length; i += 4, p++) {
    const r = image.data[i]!;
    const g = image.data[i + 1]!;
    const b = image.data[i + 2]!;
    yPlane[p] = 0.299 * r + 0.587 * g + 0.114 * b - 128;
    cbPlane[p] = -0.168736 * r - 0.331264 * g + 0.5 * b;
    crPlane[p] = 0.5 * r - 0.418688 * g - 0.081312 * b;
  }

  const header: number[] = [0xff, 0xd8];
  marker(header, 0xe0, [0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00]);
  marker(header, 0xdb, [0x00, ...yTable, 0x01, ...cTable]);
  marker(header, 0xc0, [0x08, height >> 8, height & 0xff, width >> 8, width & 0xff, 0x03, 0x01, 0x11, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01]);
  marker(header, 0xc4, [0x00, ...DC_LUMA_BITS, ...DC_LUMA_VAL, 0x10, ...AC_LUMA_BITS, ...AC_LUMA_VAL]);
  marker(header, 0xc4, [0x01, ...DC_CHROMA_BITS, ...DC_CHROMA_VAL, 0x11, ...AC_CHROMA_BITS, ...AC_CHROMA_VAL]);
  marker(header, 0xda, [0x03, 0x01, 0x00, 0x02, 0x11, 0x03, 0x11, 0x00, 0x3f, 0x00]);

  const writer = new BitWriter();
  let dcYPrev = 0;
  let dcCbPrev = 0;
  let dcCrPrev = 0;
  const block = new Float64Array(64);
  const sample = (plane: Float64Array, x0: number, y0: number) => {
    for (let y = 0; y < 8; y++) {
      const yy = Math.min(height - 1, y0 + y);
      for (let x = 0; x < 8; x++) {
        const xx = Math.min(width - 1, x0 + x);
        block[y * 8 + x] = plane[yy * width + xx]!;
      }
    }
  };
  for (let y = 0; y < height; y += 8) {
    for (let x = 0; x < width; x += 8) {
      sample(yPlane, x, y);
      dcYPrev = writeBlock(writer, block, yTable, dcY, acY, dcYPrev);
      sample(cbPlane, x, y);
      dcCbPrev = writeBlock(writer, block, cTable, dcC, acC, dcCbPrev);
      sample(crPlane, x, y);
      dcCrPrev = writeBlock(writer, block, cTable, dcC, acC, dcCrPrev);
    }
  }
  return Uint8Array.from([...header, ...writer.finish(), 0xff, 0xd9]);
}
