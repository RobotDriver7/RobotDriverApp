/** Byte-mode QR, versions 1-4, error correction M. Enough for short labels and links. */

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]!;
})();

function gfMul(a: number, b: number): number {
  if (!a || !b) return 0;
  return EXP[LOG[a]! + LOG[b]!]!;
}

function rsGenerator(degree: number): number[] {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j]!;
      next[j + 1] ^= gfMul(poly[j]!, EXP[i]!);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data: number[], degree: number): number[] {
  const gen = rsGenerator(degree);
  const ecc = new Array(degree).fill(0);
  for (const value of data) {
    const factor = value ^ ecc[0]!;
    ecc.shift();
    ecc.push(0);
    if (!factor) continue;
    for (let i = 0; i < degree; i++) ecc[i] ^= gfMul(gen[i + 1]!, factor);
  }
  return ecc;
}

interface VersionInfo {
  version: number;
  size: number;
  dataCodewords: number;
  eccCodewords: number;
  align: number[];
}

const VERSIONS: VersionInfo[] = [
  { version: 1, size: 21, dataCodewords: 16, eccCodewords: 10, align: [] },
  { version: 2, size: 25, dataCodewords: 28, eccCodewords: 16, align: [18] },
  { version: 3, size: 29, dataCodewords: 44, eccCodewords: 26, align: [22] },
  { version: 4, size: 33, dataCodewords: 64, eccCodewords: 18, align: [26] },
];

function chooseVersion(byteLength: number): VersionInfo {
  for (const info of VERSIONS) {
    const capacity = info.dataCodewords - 2;
    if (byteLength <= capacity) return info;
  }
  throw new Error("QR text is too long. Use a shorter label or link.");
}

function bitsToBytes(bits: number[]): number[] {
  const bytes: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let value = 0;
    for (let b = 0; b < 8; b++) value = (value << 1) | (bits[i + b] ?? 0);
    bytes.push(value);
  }
  return bytes;
}

function encodeData(text: string, info: VersionInfo): number[] {
  const bytes = [...new TextEncoder().encode(text)];
  const bits: number[] = [];
  const push = (value: number, count: number) => {
    for (let i = count - 1; i >= 0; i--) bits.push((value >> i) & 1);
  };
  push(0b0100, 4);
  push(bytes.length, 8);
  for (const value of bytes) push(value, 8);
  const capacityBits = info.dataCodewords * 8;
  const terminator = Math.min(4, capacityBits - bits.length);
  for (let i = 0; i < terminator; i++) bits.push(0);
  while (bits.length % 8) bits.push(0);
  const data = bitsToBytes(bits);
  const pads = [0xec, 0x11];
  let pad = 0;
  while (data.length < info.dataCodewords) data.push(pads[pad++ % 2]!);
  return data;
}

function blank(size: number): { modules: (boolean | null)[][]; reserved: boolean[][] } {
  return {
    modules: Array.from({ length: size }, () => Array<boolean | null>(size).fill(null)),
    reserved: Array.from({ length: size }, () => Array<boolean>(size).fill(false)),
  };
}

function setModule(grid: ReturnType<typeof blank>, x: number, y: number, dark: boolean, reserve = true): void {
  if (x < 0 || y < 0 || y >= grid.modules.length || x >= grid.modules.length) return;
  grid.modules[y]![x] = dark;
  if (reserve) grid.reserved[y]![x] = true;
}

function finder(grid: ReturnType<typeof blank>, x: number, y: number): void {
  for (let dy = -1; dy <= 7; dy++) {
    for (let dx = -1; dx <= 7; dx++) {
      const xx = x + dx;
      const yy = y + dy;
      const dark = dx >= 0 && dx <= 6 && dy >= 0 && dy <= 6 && (dx === 0 || dx === 6 || dy === 0 || dy === 6 || (dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4));
      setModule(grid, xx, yy, dark);
    }
  }
}

function alignment(grid: ReturnType<typeof blank>, cx: number, cy: number): void {
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const dark = Math.max(Math.abs(dx), Math.abs(dy)) !== 1;
      setModule(grid, cx + dx, cy + dy, dark);
    }
  }
}

function formatBits(mask: number): number {
  let data = (0b00 << 3) | mask; // ECC M = 00
  let bits = data << 10;
  const gen = 0b10100110111;
  for (let i = 14; i >= 10; i--) {
    if ((bits >> i) & 1) bits ^= gen << (i - 10);
  }
  return ((data << 10) | bits) ^ 0b101010000010010;
}

function placeFormat(grid: ReturnType<typeof blank>, mask: number): void {
  const bits = formatBits(mask);
  const size = grid.modules.length;
  const positionsA = [
    [0, 8], [1, 8], [2, 8], [3, 8], [4, 8], [5, 8], [7, 8], [8, 8],
    [8, 7], [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
  ];
  const positionsB = [
    [8, size - 1], [8, size - 2], [8, size - 3], [8, size - 4], [8, size - 5], [8, size - 6], [8, size - 7],
    [size - 8, 8], [size - 7, 8], [size - 6, 8], [size - 5, 8], [size - 4, 8], [size - 3, 8], [size - 2, 8], [size - 1, 8],
  ];
  for (let i = 0; i < 15; i++) {
    const dark = ((bits >> i) & 1) === 1;
    setModule(grid, positionsA[i]![0]!, positionsA[i]![1]!, dark);
    setModule(grid, positionsB[i]![0]!, positionsB[i]![1]!, dark);
  }
  setModule(grid, 8, size - 8, true);
}

function maskBit(mask: number, x: number, y: number): boolean {
  switch (mask) {
    case 0: return (x + y) % 2 === 0;
    case 1: return y % 2 === 0;
    case 2: return x % 3 === 0;
    case 3: return (x + y) % 3 === 0;
    case 4: return (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0;
    case 5: return ((x * y) % 2) + ((x * y) % 3) === 0;
    case 6: return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0;
    default: return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
  }
}

function placeData(grid: ReturnType<typeof blank>, codewords: number[], mask: number): void {
  const size = grid.modules.length;
  const bits: number[] = [];
  for (const value of codewords) {
    for (let i = 7; i >= 0; i--) bits.push((value >> i) & 1);
  }
  let index = 0;
  let upward = true;
  for (let x = size - 1; x > 0; x -= 2) {
    if (x === 6) x--;
    for (let i = 0; i < size; i++) {
      const y = upward ? size - 1 - i : i;
      for (const dx of [0, -1]) {
        const xx = x + dx;
        if (grid.reserved[y]![xx]) continue;
        const bit = bits[index++] ?? 0;
        const dark = (bit === 1) !== maskBit(mask, xx, y);
        grid.modules[y]![xx] = dark;
      }
    }
    upward = !upward;
  }
}

function penalty(modules: boolean[][]): number {
  const size = modules.length;
  let score = 0;
  for (let y = 0; y < size; y++) {
    let run = 1;
    for (let x = 1; x < size; x++) {
      if (modules[y]![x] === modules[y]![x - 1]) run++;
      else {
        if (run >= 5) score += run - 2;
        run = 1;
      }
    }
    if (run >= 5) score += run - 2;
  }
  return score;
}

export function qrModules(text: string): boolean[][] {
  const info = chooseVersion(new TextEncoder().encode(text).length);
  const data = encodeData(text, info);
  const ecc = rsEncode(data, info.eccCodewords);
  // Version 4-M uses 2 blocks; keep a single block for versions 1-3 and a simple interleave for v4.
  let codewords = [...data, ...ecc];
  if (info.version === 4) {
    const blockData = 32;
    const blockEcc = 9;
    const blocks = [data.slice(0, blockData), data.slice(blockData)];
    const eccBlocks = blocks.map((block) => rsEncode(block, blockEcc));
    codewords = [];
    for (let i = 0; i < blockData; i++) for (const block of blocks) codewords.push(block[i]!);
    for (let i = 0; i < blockEcc; i++) for (const block of eccBlocks) codewords.push(block[i]!);
  }

  let best: boolean[][] | null = null;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const grid = blank(info.size);
    finder(grid, 0, 0);
    finder(grid, info.size - 7, 0);
    finder(grid, 0, info.size - 7);
    for (let i = 8; i < info.size - 8; i++) {
      setModule(grid, i, 6, i % 2 === 0);
      setModule(grid, 6, i, i % 2 === 0);
    }
    for (const pos of info.align) alignment(grid, pos, pos);
    placeFormat(grid, mask);
    placeData(grid, codewords, mask);
    const modules = grid.modules.map((row) => row.map((cell) => !!cell));
    const score = penalty(modules);
    if (score < bestScore) {
      bestScore = score;
      best = modules;
    }
  }
  return best!;
}
