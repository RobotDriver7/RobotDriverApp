import type { Point2 } from "./contour";
import { detectMat, detectWorkpieceOnMat, type MatDetection, type WorkpieceOnMat } from "./mat";
import type { RgbaImage } from "./mat-synth";

/**
 * Stock HUENIT camera facts used by the no-install path.
 * The camera does not answer arm commands with shape, color, or blob results.
 */
export const STOCK_CAMERA = {
  returnsResultsOverArm: false,
  returnsMatCornersOverArm: false,
  returnsRotationOverArm: false,
  cameraUsbBaud: 1_500_000,
  armUartBaud: 115200,
  frameWidth: 320,
  frameHeight: 240,
} as const;

export const STOCK_CAMERA_UNAVAILABLE =
  "The stock camera does not send a picture through the arm. Locate the mat from two ruler corners, then place the piece on the tape or corner stop.";

export interface StockFind {
  mat: MatDetection;
  piece: WorkpieceOnMat;
}

/** Find the mat and workpiece in a frame that already arrived from the stock camera or the mock photo. */
export function findOnStockFrame(image: RgbaImage): StockFind | null {
  const mat = detectMat(image);
  if (!mat || !mat.orientationCertain) return null;
  const piece = detectWorkpieceOnMat(image, mat);
  if (!piece) return null;
  return { mat, piece };
}

export interface YoloHit {
  classId: number;
  x: number;
  y: number;
  w: number;
  h: number;
  rect: [number, number, number, number];
  value: number;
}

/** Parse the stock YOLO list: [classid, x, y, w, h, rect, value]. */
export function parseYoloList(value: unknown): YoloHit[] {
  if (!Array.isArray(value)) return [];
  const hits: YoloHit[] = [];
  for (const item of value) {
    if (!Array.isArray(item) || item.length < 7) continue;
    const rect = Array.isArray(item[5]) ? item[5].map(Number) : [];
    if (rect.length < 4 || rect.some((n) => !Number.isFinite(n))) continue;
    hits.push({
      classId: Number(item[0]),
      x: Number(item[1]),
      y: Number(item[2]),
      w: Number(item[3]),
      h: Number(item[4]),
      rect: [rect[0]!, rect[1]!, rect[2]!, rect[3]!],
      value: Number(item[6]),
    });
  }
  return hits;
}

export interface LabCamOutput {
  idx?: number;
  percent?: number;
  rect?: Point2 | { x: number; y: number; w: number; h: number };
  className?: string;
  tagId?: string;
  qrInfo?: string;
}

/** LAB camera results vary by model. A missing field means that model does not produce it. */
export function parseLabCamOutput(value: unknown): LabCamOutput | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const out: LabCamOutput = {};
  if (typeof raw.idx === "number") out.idx = raw.idx;
  if (typeof raw.percent === "number") out.percent = raw.percent;
  if (typeof raw.class_name === "string") out.className = raw.class_name;
  if (typeof raw.tagId === "string") out.tagId = raw.tagId;
  if (typeof raw.qrInfo === "string") out.qrInfo = raw.qrInfo;
  if (Array.isArray(raw.rect) && raw.rect.length >= 4) {
    out.rect = {
      x: Number(raw.rect[0]),
      y: Number(raw.rect[1]),
      w: Number(raw.rect[2]),
      h: Number(raw.rect[3]),
    };
  }
  return out;
}

export type CameraPath = "mock-stock" | "stock-frame" | "bridge" | "register";

export function chooseCameraPath(input: {
  mock: boolean;
  bridgeEnabled: boolean;
  bridgeHeard: boolean;
  stockFrame: boolean;
  mockPicture?: boolean;
}): CameraPath {
  if (input.mock) return input.mockPicture === false ? "register" : "mock-stock";
  if (input.stockFrame) return "stock-frame";
  if (input.bridgeEnabled && input.bridgeHeard) return "bridge";
  return "register";
}
