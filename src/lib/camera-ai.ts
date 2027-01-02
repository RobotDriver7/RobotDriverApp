import { cameraPayload } from "./camera-bridge";

export function cameraColorCommand(prefer = ""): string {
  const safe = prefer.trim().toLowerCase().replace(/[^a-z]/g, "");
  return safe ? `M118 P0 CAMCOLOR ${safe}` : "M118 P0 CAMCOLOR";
}
export const CAMERA_FACE_COMMAND = "M118 P0 CAMFACE";
export const CAMERA_CLASS_CLEAR = "M118 P0 CAMCLASS CLEAR";
export const CAMERA_CLASS_RUN = "M118 P0 CAMCLASS RUN";

export function cameraClassAddCommand(label: string): string {
  const safe = label.trim().replace(/\s+/g, "_").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 16) || "object";
  return `M118 P0 CAMCLASS ADD ${safe}`;
}

export interface CameraAiHit {
  kind: "color" | "face" | "class" | "shape";
  label: string;
  confidence: number;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
}

function payload(line: string): string {
  return cameraPayload(line);
}

export function parseCamColor(line: string): CameraAiHit | null {
  const text = payload(line);
  if (/^CAMCO\s+none$/i.test(text)) return { kind: "color", label: "none", confidence: 0 };
  const match = text.match(/^CAMCO\s+(\S+)\s+(\d+)\s+(-?\d+)\s+(-?\d+)\s+(\d+)\s+(\d+)$/i);
  if (!match) return null;
  return {
    kind: "color",
    label: match[1]!,
    confidence: Math.max(0, Math.min(1, Number(match[2]) / 100)),
    x: Number(match[3]),
    y: Number(match[4]),
    w: Number(match[5]),
    h: Number(match[6]),
  };
}

export function parseCamFace(line: string): CameraAiHit | null {
  const text = payload(line);
  if (/^CAMFA\s+none$/i.test(text)) return { kind: "face", label: "none", confidence: 0 };
  const match = text.match(/^CAMFA\s+face\s+(\d+)\s+(-?\d+)\s+(-?\d+)\s+(\d+)\s+(\d+)$/i);
  if (!match) return null;
  return {
    kind: "face",
    label: "face",
    confidence: Math.max(0, Math.min(1, Number(match[1]) / 100)),
    x: Number(match[2]),
    y: Number(match[3]),
    w: Number(match[4]),
    h: Number(match[5]),
  };
}

export function parseCamClass(line: string): CameraAiHit | null {
  const text = payload(line);
  if (/^CAMCI\s+none$/i.test(text)) return { kind: "class", label: "none", confidence: 0 };
  const match = text.match(/^CAMCI\s+(\S+)\s+(\d+)$/i);
  if (!match) return null;
  return {
    kind: "class",
    label: match[1]!.replace(/_/g, " "),
    confidence: Math.max(0, Math.min(1, Number(match[2]) / 100)),
  };
}

export function parseCameraAiLine(line: string): CameraAiHit | null {
  return parseCamColor(line) ?? parseCamFace(line) ?? parseCamClass(line);
}

export function friendlyAiResult(hit: CameraAiHit): string {
  if (hit.label === "none") {
    if (hit.kind === "face") return "No face in the camera picture.";
    if (hit.kind === "color") return "No strong color in the camera picture.";
    return "The camera has not learned this yet.";
  }
  const pct = Math.round(hit.confidence * 100);
  if (hit.kind === "face") return `Face ${pct}%.`;
  if (hit.kind === "color") return `${hit.label} ${pct}%.`;
  if (hit.kind === "shape") return `Shape ${pct}%.`;
  return `${hit.label} ${pct}%.`;
}
