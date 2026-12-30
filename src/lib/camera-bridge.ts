/** Camera bridge over the arm USB link. Protocol from ledicarus/huenit-control-center. */

export const CAMERA_PING_COMMAND = "M118 P0 CAMPING 1";
export const CAMERA_SNAP_COMMAND = "M118 P0 CAMSNAP 35 half";
export const CAMERA_CHUNK_BYTES = 45;

export interface CameraImageHeader {
  bytes: number;
  chunks: number;
  sum16: number;
}

export interface CameraAssembly {
  header: CameraImageHeader | null;
  chunks: Map<number, string>;
  error: string | null;
  done: boolean;
  pong: string | null;
}

export function emptyAssembly(): CameraAssembly {
  return { header: null, chunks: new Map(), error: null, done: false, pong: null };
}

export function cameraPayload(line: string): string {
  const text = line.trim();
  const relay = text.match(/^M118\s+(?:P\d+\s+)?(.+)$/i);
  return (relay?.[1] ?? text).trim();
}

export function ingestCameraLine(state: CameraAssembly, line: string): CameraAssembly {
  const text = cameraPayload(line);
  const pong = text.match(/\bCAMPONG\b\s*(\S*)/i);
  if (pong) state.pong = pong[1] || "1";
  const header = text.match(/\bCAMIMG\s+(\d+)\s+(\d+)\s+(\d+)/i);
  if (header) {
    state.header = {
      bytes: Number(header[1]),
      chunks: Number(header[2]),
      sum16: Number(header[3]),
    };
    state.chunks = new Map();
    state.error = null;
    state.done = false;
  }
  const chunk = text.match(/\bCAMD\s+(\d+)\s+([A-Za-z0-9+/=]+)/i);
  if (chunk) state.chunks.set(Number(chunk[1]), chunk[2]!);
  const err = text.match(/\bCAMERR\s+(\S+)/i);
  if (err) {
    state.error = err[1]!;
    state.done = true;
  }
  if (/\bCAMEND\b/i.test(text)) state.done = true;
  return state;
}

export function decodeBase64(text: string): Uint8Array {
  const binary = atob(text);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

export function encodeBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const value of bytes) binary += String.fromCharCode(value);
  return btoa(binary);
}

export function checksum16(bytes: Uint8Array): number {
  let sum = 0;
  for (const value of bytes) sum += value;
  return sum & 0xffff;
}

export function finishCameraImage(state: CameraAssembly): Uint8Array {
  if (state.error) throw new Error(`Camera error: ${state.error}`);
  if (!state.header) throw new Error("Camera snapshot header was lost.");
  const missing: number[] = [];
  for (let i = 0; i < state.header.chunks; i++) {
    if (!state.chunks.has(i)) missing.push(i);
  }
  if (missing.length) {
    throw new Error(`Camera snapshot incomplete: ${missing.length} of ${state.header.chunks} chunks missing.`);
  }
  const parts: Uint8Array[] = [];
  let total = 0;
  for (let i = 0; i < state.header.chunks; i++) {
    const part = decodeBase64(state.chunks.get(i)!);
    parts.push(part);
    total += part.length;
  }
  const data = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    data.set(part, offset);
    offset += part.length;
  }
  if (data.length !== state.header.bytes || checksum16(data) !== state.header.sum16) {
    throw new Error("Camera snapshot checksum did not match.");
  }
  return data;
}

export function cameraImageLines(jpeg: Uint8Array): string[] {
  const chunks = Math.ceil(jpeg.length / CAMERA_CHUNK_BYTES) || 1;
  const lines = [`CAMIMG ${jpeg.length} ${chunks} ${checksum16(jpeg)}`];
  for (let i = 0; i < chunks; i++) {
    const slice = jpeg.subarray(i * CAMERA_CHUNK_BYTES, (i + 1) * CAMERA_CHUNK_BYTES);
    lines.push(`CAMD ${i} ${encodeBase64(slice)}`);
  }
  lines.push("CAMEND");
  return lines;
}
