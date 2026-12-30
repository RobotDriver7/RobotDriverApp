import type { Point2 } from "./contour";
import type { Polyline } from "./image-gcode";
import type { MatPose } from "./mat-pose";
import { matMmToArm } from "./mat-pose";

/**
 * Firmware 2.1.0 drops a Bluetooth line once its length passes 94 characters
 * (`movi.n` 94, then drop). Keep every forwarded line at or under 90.
 * 36 data bytes matches the snapshot chunk size and stays inside that budget.
 */
export const CAMJOB_CHUNK_BYTES = 36;
export const CAMERA_JOB_LINE_BUDGET = 90;
export const BLE_LINE_DROP_AFTER = 94;

export interface CameraJobDesign {
  width: number;
  height: number;
  lines: Polyline[];
}

export interface CameraJobParams {
  powerS: number;
  feed: number;
  z: number;
  marginMm: number;
  pointerS: number;
}

export function checksum16(bytes: Uint8Array): number {
  let sum = 0;
  for (const value of bytes) sum = (sum + value) & 0xffff;
  return sum;
}

export function encodeBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const value of bytes) binary += String.fromCharCode(value);
  return btoa(binary);
}

export function decodeBase64(text: string): Uint8Array {
  const binary = atob(text);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

export function packDesign(design: CameraJobDesign): Uint8Array {
  const body = JSON.stringify({
    w: round2(design.width),
    h: round2(design.height),
    p: design.lines.map((line) => line.points.map((point) => [round2(point.x), round2(point.y)])),
  });
  return new TextEncoder().encode(body);
}

export function unpackDesign(bytes: Uint8Array): CameraJobDesign | null {
  try {
    const raw = JSON.parse(new TextDecoder().decode(bytes)) as { w?: number; h?: number; p?: number[][][] };
    if (!raw.w || !raw.h || !Array.isArray(raw.p)) return null;
    return {
      width: raw.w,
      height: raw.h,
      lines: raw.p.map((line) => ({
        points: line.map((point) => ({ x: Number(point[0]), y: Number(point[1]) })),
      })),
    };
  } catch {
    return null;
  }
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Lines the phone writes. Each one is forwarded only if the arm relays M118 P0 to the camera UART. */
export function cameraJobUploadLines(design: CameraJobDesign, params: CameraJobParams): string[] {
  const packed = packDesign(design);
  const lines = [
    "M118 P0 CAMJOB BEGIN",
    `M118 P0 CAMJOB P S${Math.round(params.powerS)} F${Math.round(params.feed)} Z${params.z.toFixed(2)} M${params.marginMm.toFixed(1)} D${Math.max(1, Math.min(5, Math.round(params.pointerS)))}`,
  ];
  for (let offset = 0; offset < packed.length; offset += CAMJOB_CHUNK_BYTES) {
    const chunk = packed.subarray(offset, offset + CAMJOB_CHUNK_BYTES);
    lines.push(`M118 P0 CAMJOB D ${encodeBase64(chunk)}`);
  }
  lines.push(`M118 P0 CAMJOB END ${checksum16(packed)}`);
  lines.push("M118 P0 CAMJOB RUN");
  for (const line of lines) {
    if (line.length > CAMERA_JOB_LINE_BUDGET) {
      throw new Error(`Camera job line is longer than ${CAMERA_JOB_LINE_BUDGET} characters.`);
    }
  }
  return lines;
}

export function cameraRegLine(pose: MatPose): string {
  return `M118 P0 CAMREG ${pose.origin.x.toFixed(2)} ${pose.origin.y.toFixed(2)} ${pose.angleDeg.toFixed(2)} ${pose.scale.toFixed(4)}`;
}

export const CAMERA_JOB_STOP = "M118 P0 CAMJOB STOP";

/** Phone stop reaches the arm directly, then asks the camera to cancel. */
export function cameraJobStopLines(): string[] {
  return ["M1601 S0", "M4100", CAMERA_JOB_STOP, "M1601 S0", "M1601 S-2"];
}

export function assembleCameraJob(chunks: readonly string[], expectedSum: number): CameraJobDesign | null {
  const parts = chunks.map((chunk) => decodeBase64(chunk));
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  if (checksum16(bytes) !== expectedSum) return null;
  return unpackDesign(bytes);
}

export interface FittedCameraJob {
  center: Point2;
  widthMm: number;
  heightMm: number;
  rotationDeg: number;
  lines: Polyline[];
}

/** Fit a design into a workpiece rectangle already expressed in arm millimetres. */
export function fitCameraJob(
  design: CameraJobDesign,
  workpiece: { center: Point2; widthMm: number; heightMm: number; angleDeg: number },
  marginMm: number,
): FittedCameraJob | null {
  const availW = workpiece.widthMm - marginMm * 2;
  const availH = workpiece.heightMm - marginMm * 2;
  if (availW <= 1 || availH <= 1 || design.width <= 0 || design.height <= 0) return null;
  const scale = Math.min(availW / design.width, availH / design.height);
  const widthMm = design.width * scale;
  const heightMm = design.height * scale;
  const rad = (workpiece.angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const lines = design.lines.map((line) => ({
    points: line.points.map((point) => {
      const x = (point.x - design.width / 2) * scale;
      const y = (design.height / 2 - point.y) * scale;
      return {
        x: workpiece.center.x + x * cos - y * sin,
        y: workpiece.center.y + x * sin + y * cos,
      };
    }),
  }));
  return { center: workpiece.center, widthMm, heightMm, rotationDeg: workpiece.angleDeg, lines };
}

export function matPointToArm(pose: MatPose, mat: Point2): Point2 {
  return matMmToArm(pose, mat);
}

export function cameraJobGcode(
  fitted: FittedCameraJob,
  params: CameraJobParams,
): string[] {
  const pointerS = Math.max(1, Math.min(5, Math.round(params.pointerS)));
  const lines = ["G21", "G90", "M1601 S-1", `M1601 S${pointerS}`];
  const outline = fitted.lines[0]?.points ?? [];
  const frame = outline.length >= 2 ? outline : [
    { x: fitted.center.x - fitted.widthMm / 2, y: fitted.center.y - fitted.heightMm / 2 },
    { x: fitted.center.x + fitted.widthMm / 2, y: fitted.center.y - fitted.heightMm / 2 },
    { x: fitted.center.x + fitted.widthMm / 2, y: fitted.center.y + fitted.heightMm / 2 },
    { x: fitted.center.x - fitted.widthMm / 2, y: fitted.center.y + fitted.heightMm / 2 },
    { x: fitted.center.x - fitted.widthMm / 2, y: fitted.center.y - fitted.heightMm / 2 },
  ];
  const first = frame[0]!;
  lines.push(`G0 X${first.x.toFixed(2)} Y${first.y.toFixed(2)} Z${params.z.toFixed(2)} F3000`);
  for (const point of frame.slice(1)) {
    lines.push(`G1 X${point.x.toFixed(2)} Y${point.y.toFixed(2)} F1800`);
  }
  lines.push("M1601 S0", `M1601 S${Math.max(0, Math.min(1000, Math.round(params.powerS)))}`);
  for (const line of fitted.lines) {
    if (line.points.length < 2) continue;
    const start = line.points[0]!;
    lines.push(`G0 X${start.x.toFixed(2)} Y${start.y.toFixed(2)} Z${params.z.toFixed(2)} F3000`);
    for (const point of line.points.slice(1)) {
      lines.push(`G1 X${point.x.toFixed(2)} Y${point.y.toFixed(2)} F${Math.round(params.feed)}`);
    }
  }
  lines.push("M1601 S0", "M1601 S-2");
  return lines;
}
