/** Camera bridge over the arm USB link. Protocol from ledicarus/huenit-control-center. */

export const CAMERA_PING_COMMAND = "M118 P0 CAMPING 1";
export const CAMERA_SNAP_COMMAND = "M118 P0 CAMSNAP 35 half";
export const CAMERA_FIND_COMMAND = "M118 P0 CAMFIND";
export const CAMERA_CHUNK_BYTES = 45;
export const CAMERA_HEARTBEAT_STALE_MS = 8000;
export const CAMERA_BRIDGE_VERSION = 11;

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
  bridgeVersion: number | null;
  found: string | null;
}

export function emptyAssembly(): CameraAssembly {
  return { header: null, chunks: new Map(), error: null, done: false, pong: null, bridgeVersion: null, found: null };
}

export function cameraPayload(line: string): string {
  const text = line.trim();
  const relay = text.match(/^M118\s+(?:P\d+\s+)?(.+)$/i);
  return (relay?.[1] ?? text).trim();
}

export function isCameraHeartbeat(line: string): boolean {
  const text = cameraPayload(line);
  return /^(CAMREADY|CAMALIVE)\b/i.test(text);
}

export function ingestCameraLine(state: CameraAssembly, line: string): CameraAssembly {
  const text = cameraPayload(line);
  const pong = text.match(/\bCAMPONG\b\s*(\S*)(?:\s+v?(\d+))?/i);
  if (pong) {
    state.pong = pong[1] || "1";
    state.bridgeVersion = pong[2] ? Number(pong[2]) : null;
  }
  const ready = text.match(/\bCAMREADY\b(?:\s+v?(\d+))?/i);
  if (ready?.[1]) state.bridgeVersion = Number(ready[1]);
  const found = text.match(/\bCAMFOUND\b\s*(\{.*\})\s*$/i);
  if (found) state.found = found[1]!;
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

export type CameraPingKind = "pong" | "no-ack" | "no-pong" | "error";

export interface CameraPingDiagnosis {
  kind: CameraPingKind;
  message: string;
}

/** Separate a silent arm from an arm that answered ok but the camera bridge did not. */
export function classifyCameraPing(input: {
  timedOut: boolean;
  ack: boolean;
  lines: readonly string[];
  pong: string | null;
  error?: string;
}): CameraPingDiagnosis {
  if (input.pong) {
    return { kind: "pong", message: `Camera bridge answered CAMPONG ${input.pong}.` };
  }
  const reply = input.lines.map((line) => line.trim()).filter(Boolean).join(" | ");
  if (input.timedOut && !input.ack && input.lines.length === 0) {
    return {
      kind: "no-ack",
      message:
        "The arm sent no reply to M118 P0 CAMPING. M118 may be unsupported, or the arm may be busy or held by another program.",
    };
  }
  if (input.timedOut && !input.ack) {
    return {
      kind: "no-ack",
      message: `The arm did not answer ok after M118 P0 CAMPING. Reply so far: ${reply || "none"}. M118 may be unsupported, or the arm may be busy.`,
    };
  }
  if (input.error) {
    return {
      kind: "error",
      message: `The arm rejected the camera ping: ${input.error}`,
    };
  }
  return {
    kind: "no-pong",
    message:
      "The arm answered ok, but the camera did not reply CAMPONG. Wait for the HUENIT home screen, then hold the unlabeled button about 2 seconds. Do not press Standby for this step. If the eye LEDs turn amber, the launcher failed. The bridge needs both /flash/bridge.py and /flash/main.py. If the camera is stuck on the loading screen, short-press Standby.",
  };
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
