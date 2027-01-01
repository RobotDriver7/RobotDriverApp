import type { Point2 } from "./contour";
import { cameraPayload } from "./camera-bridge";
import { SHAPE_LINE_LIMIT } from "./shape-template";

export const CAMERA_SHAPE_COMMAND = "M118 P0 CAMSHAPE";
export const LIVE_VIEW_MIN_BYTES_PER_SEC = 1200;
export const LIVE_VIEW_MAX_FRAME_MS = 6000;

export interface CamShapeResult {
  confidence: number;
  mode: "design" | "workpiece";
  centerPx: Point2;
  angleDeg: number;
  scale: number;
  cornersPx: Point2[];
  widthPx: number;
  heightPx: number;
}

export interface LinkSample {
  bytes: number;
  ms: number;
}

export function linkBytesPerSecond(sample: LinkSample): number {
  if (!(sample.ms > 0) || !(sample.bytes > 0)) return 0;
  return (sample.bytes * 1000) / sample.ms;
}

/** Live view stays off unless this link actually carried a picture fast enough. */
export function liveViewSupported(sample: LinkSample | null): boolean {
  if (!sample) return false;
  return sample.ms <= LIVE_VIEW_MAX_FRAME_MS && linkBytesPerSecond(sample) >= LIVE_VIEW_MIN_BYTES_PER_SEC;
}

export function liveViewGateMessage(sample: LinkSample | null, link: "usb" | "ble" | "mock" | "none"): string {
  if (liveViewSupported(sample)) {
    const rate = Math.round(linkBytesPerSecond(sample!));
    return `Live view is on. This ${link === "ble" ? "Bluetooth" : link === "usb" ? "USB" : "practice"} link carried ${rate} bytes per second.`;
  }
  if (!sample) {
    return "Live view stays off until the arm link is measured. Auto-position uses the shape result.";
  }
  return "This arm link is too slow for live view. Auto-position uses the shape result. The camera stays on the arm.";
}

function nums(text: string): number[] {
  return text.trim().split(/\s+/).map(Number).filter((value) => Number.isFinite(value));
}

export function encodeCamShape(result: CamShapeResult): string {
  const corners = result.cornersPx.slice(0, 4).flatMap((point) => [Math.round(point.x), Math.round(point.y)]);
  const line = [
    "CAMSH",
    Math.round(result.confidence * 100),
    result.mode === "design" ? "d" : "w",
    Math.round(result.centerPx.x),
    Math.round(result.centerPx.y),
    Math.round(result.angleDeg * 10),
    Math.round(result.scale * 1000),
    Math.round(result.widthPx),
    Math.round(result.heightPx),
    ...corners,
  ].join(" ");
  if (line.length > SHAPE_LINE_LIMIT) throw new Error("Shape result is too long for the arm link.");
  return line;
}

export function parseCamShape(line: string): CamShapeResult | null {
  const text = cameraPayload(line);
  const match = text.match(/^CAMSH\s+(\d+)\s+([dw])\s+(.+)$/i);
  if (!match) return null;
  const values = nums(match[3]!);
  if (values.length < 14) return null;
  const cornersPx: Point2[] = [];
  for (let i = 0; i < 4; i++) cornersPx.push({ x: values[6 + i * 2]!, y: values[7 + i * 2]! });
  return {
    confidence: Math.max(0, Math.min(1, Number(match[1]) / 100)),
    mode: match[2]!.toLowerCase() === "d" ? "design" : "workpiece",
    centerPx: { x: values[0]!, y: values[1]! },
    angleDeg: values[2]! / 10,
    scale: values[3]! / 1000,
    widthPx: values[4]!,
    heightPx: values[5]!,
    cornersPx,
  };
}

/** Split an optional thumbnail into Bluetooth-sized pieces. Shape results do not use this. */
export function chunkThumbnail(bytes: Uint8Array, chunkBytes = 18): string[] {
  const lines: string[] = [];
  for (let offset = 0, index = 0; offset < bytes.length; offset += chunkBytes, index++) {
    const slice = bytes.subarray(offset, offset + chunkBytes);
    let binary = "";
    for (const value of slice) binary += String.fromCharCode(value);
    const line = `CAMT ${index} ${btoa(binary)}`;
    if (line.length > SHAPE_LINE_LIMIT) throw new Error("Thumbnail chunk is too long for the arm link.");
    lines.push(line);
  }
  lines.push(`CAMTEND ${bytes.length}`);
  return lines;
}
