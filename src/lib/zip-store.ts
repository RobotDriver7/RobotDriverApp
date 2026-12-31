function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (const value of data) {
    crc ^= value;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function u16(value: number): Uint8Array {
  return new Uint8Array([value & 0xff, (value >>> 8) & 0xff]);
}

function u32(value: number): Uint8Array {
  return new Uint8Array([value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff]);
}

function concat(parts: Uint8Array[]): Uint8Array {
  const size = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

export function zipStore(files: Array<{ name: string; text?: string; bytes?: Uint8Array }>): Blob {
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const file of files) {
    const name = new TextEncoder().encode(file.name);
    const data = file.bytes ?? new TextEncoder().encode(file.text ?? "");
    const crc = crc32(data);
    const local = concat([
      u32(0x04034b50),
      u16(20),
      u16(0),
      u16(0),
      u16(0),
      u16(0),
      u32(crc),
      u32(data.length),
      u32(data.length),
      u16(name.length),
      u16(0),
      name,
      data,
    ]);
    const central = concat([
      u32(0x02014b50),
      u16(20),
      u16(20),
      u16(0),
      u16(0),
      u16(0),
      u16(0),
      u32(crc),
      u32(data.length),
      u32(data.length),
      u16(name.length),
      u16(0),
      u16(0),
      u16(0),
      u16(0),
      u32(0),
      u32(offset),
      name,
    ]);
    locals.push(local);
    centrals.push(central);
    offset += local.length;
  }
  const centralDir = concat(centrals);
  const end = concat([
    u32(0x06054b50),
    u16(0),
    u16(0),
    u16(files.length),
    u16(files.length),
    u32(centralDir.length),
    u32(offset),
    u16(0),
  ]);
  const bytes = concat([...locals, centralDir, end]);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy], { type: "application/zip" });
}

export interface ZipEntry {
  name: string;
  bytes: Uint8Array;
}

function readU16(data: Uint8Array, offset: number): number {
  return data[offset]! | (data[offset + 1]! << 8);
}

function readU32(data: Uint8Array, offset: number): number {
  return (data[offset]! | (data[offset + 1]! << 8) | (data[offset + 2]! << 16) | (data[offset + 3]! << 24)) >>> 0;
}

async function inflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") {
    throw new Error("This zip is compressed. Export it again from RobotDriver.");
  }
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const stream = new Blob([copy]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Read a zip written by RobotDriver, or a normal deflated zip. */
export async function zipRead(buffer: ArrayBuffer): Promise<ZipEntry[]> {
  const data = new Uint8Array(buffer);
  const entries: ZipEntry[] = [];
  let offset = 0;
  while (offset + 30 <= data.length) {
    if (readU32(data, offset) !== 0x04034b50) break;
    const method = readU16(data, offset + 8);
    const flags = readU16(data, offset + 6);
    const compSize = readU32(data, offset + 18);
    const nameLen = readU16(data, offset + 26);
    const extraLen = readU16(data, offset + 28);
    if (flags & 0x08) throw new Error("This zip uses a data descriptor RobotDriver cannot open.");
    const nameStart = offset + 30;
    const name = new TextDecoder().decode(data.subarray(nameStart, nameStart + nameLen));
    const start = nameStart + nameLen + extraLen;
    const packed = data.subarray(start, start + compSize);
    if (start + compSize > data.length) throw new Error("This zip is incomplete.");
    const bytes = method === 0 ? packed.slice() : method === 8 ? await inflateRaw(packed) : null;
    if (!bytes) throw new Error("This zip uses compression RobotDriver cannot open.");
    entries.push({ name, bytes });
    offset = start + compSize;
  }
  if (!entries.length) throw new Error("That file is not a RobotDriver zip.");
  return entries;
}
