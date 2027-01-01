import { applyHomography, fitHomography, type Homography } from "./calibration";
import type { Point2 } from "./contour";
import type { MatDetection, WorkpieceOnMat } from "./mat";
import { MAT_HEIGHT_MM, MAT_INCH_MM, MAT_WIDTH_MM } from "./mat-synth";
import type { ShapeDetection, ShapeKind } from "./shape";
import { cameraPayload } from "./camera-bridge";

export const CAMERA_FIND_COMMAND = "M118 P0 CAMFIND";
export const CAMFIND_MIN_CONFIDENCE = 0.55;
export const BRIDGE_VERSION = 10;

const KINDS: ShapeKind[] = ["triangle", "square", "rectangle", "circle", "oval", "unknown"];

export interface CamFindResult {
  version: number;
  cornersPx: Point2[];
  kind: ShapeKind;
  centerPx: Point2;
  angleDeg: number;
  widthPx: number;
  heightPx: number;
  polygonPx: Point2[];
  confidence: number;
  orientationCertain: boolean;
}

function asPoint(value: unknown): Point2 | null {
  if (!Array.isArray(value) || value.length < 2) return null;
  const x = Number(value[0]);
  const y = Number(value[1]);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x, y };
}

function asPoints(value: unknown, limit: number): Point2[] {
  if (!Array.isArray(value)) return [];
  const points: Point2[] = [];
  for (const item of value) {
    const point = asPoint(item);
    if (point) points.push(point);
    if (points.length >= limit) break;
  }
  return points;
}

export function parseCamFound(line: string): CamFindResult | null {
  const text = cameraPayload(line);
  const match = text.match(/\bCAMFOUND\b\s*(\{.*\})\s*$/i);
  if (!match) return null;
  try {
    const raw = JSON.parse(match[1]!) as Record<string, unknown>;
    const corners = asPoints(raw.c, 4);
    const polygon = asPoints(raw.p, 16);
    const kind = KINDS.includes(raw.k as ShapeKind) ? (raw.k as ShapeKind) : "unknown";
    const confidence = Number(raw.q);
    if (corners.length !== 4 || polygon.length < 3 || !Number.isFinite(confidence)) return null;
    return {
      version: Number(raw.v) || 1,
      cornersPx: corners,
      kind,
      centerPx: { x: Number(raw.x) || 0, y: Number(raw.y) || 0 },
      angleDeg: Number(raw.a) || 0,
      widthPx: Number(raw.w) || 0,
      heightPx: Number(raw.h) || 0,
      polygonPx: polygon,
      confidence: Math.max(0, Math.min(1, confidence > 1 ? confidence / 100 : confidence)),
      orientationCertain: raw.o === 0 || raw.o === false ? false : true,
    };
  } catch {
    return null;
  }
}

export function encodeCamFound(result: CamFindResult): string {
  const round = (point: Point2) => [Math.round(point.x), Math.round(point.y)];
  return `CAMFOUND ${JSON.stringify({
    v: result.version,
    c: result.cornersPx.map(round),
    k: result.kind,
    x: Math.round(result.centerPx.x),
    y: Math.round(result.centerPx.y),
    a: Math.round(result.angleDeg * 10) / 10,
    w: Math.round(result.widthPx),
    h: Math.round(result.heightPx),
    p: result.polygonPx.slice(0, 16).map(round),
    q: Math.round(result.confidence * 100) / 100,
    o: result.orientationCertain ? 1 : 0,
  })}`;
}

export function camFindUsable(result: CamFindResult | null): result is CamFindResult {
  return !!result && result.orientationCertain && result.confidence >= CAMFIND_MIN_CONFIDENCE && result.kind !== "unknown";
}

function homographyFromCorners(corners: Point2[]): Homography | null {
  return fitHomography([
    { pixel: corners[0]!, arm: { x: 0, y: 0 } },
    { pixel: corners[1]!, arm: { x: MAT_WIDTH_MM, y: 0 } },
    { pixel: corners[2]!, arm: { x: MAT_WIDTH_MM, y: MAT_HEIGHT_MM } },
    { pixel: corners[3]!, arm: { x: 0, y: MAT_HEIGHT_MM } },
  ]);
}

export function matFromCamFind(result: CamFindResult): MatDetection | null {
  const homography = homographyFromCorners(result.cornersPx);
  if (!homography) return null;
  return {
    confidence: result.confidence,
    orientationCertain: result.orientationCertain,
    cornersPx: result.cornersPx,
    homography,
    gridLinesPx: [],
    angleLinesPx: [],
    houghFamilies: 2,
    message: result.orientationCertain
      ? `Camera found the mat, confidence ${(result.confidence * 100).toFixed(0)}%.`
      : "Camera found the mat, but the origin corner was not certain.",
  };
}

function foldAngle(angleDeg: number, period: number): number {
  let angle = angleDeg % period;
  if (angle > period / 2) angle -= period;
  if (angle <= -period / 2) angle += period;
  return angle;
}

function orientedSize(points: readonly Point2[]): { width: number; height: number } {
  const cx = points.reduce((sum, point) => sum + point.x, 0) / points.length;
  const cy = points.reduce((sum, point) => sum + point.y, 0) / points.length;
  let best = Infinity;
  let width = 0;
  let height = 0;
  for (let deg = 0; deg < 90; deg += 2) {
    const rad = (deg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const point of points) {
      const dx = point.x - cx;
      const dy = point.y - cy;
      const x = dx * cos + dy * sin;
      const y = -dx * sin + dy * cos;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
    const w = maxX - minX;
    const h = maxY - minY;
    if (w * h < best) {
      best = w * h;
      width = Math.max(w, h);
      height = Math.min(w, h);
    }
  }
  return { width, height };
}

export function workpieceFromCamFind(result: CamFindResult, mat: MatDetection): WorkpieceOnMat | null {
  const outlineMatMm: Point2[] = [];
  for (const point of result.polygonPx) {
    const mapped = applyHomography(mat.homography, point);
    if (mapped) outlineMatMm.push(mapped);
  }
  const center = applyHomography(mat.homography, result.centerPx);
  if (!center || outlineMatMm.length < 3) return null;
  const size = orientedSize(outlineMatMm);
  const widthMm = size.width;
  const heightMm = size.height;
  const shape: ShapeDetection = {
    kind: result.kind,
    confidence: result.confidence,
    outline: result.polygonPx,
    vertices: result.kind === "circle" || result.kind === "oval" ? [] : result.polygonPx,
    centroid: result.centerPx,
    incenter: result.centerPx,
    width: result.widthPx,
    height: result.heightPx,
    radius: result.kind === "circle" ? result.widthPx / 2 : null,
    angleDeg: result.angleDeg,
    area: Math.max(1, result.widthPx * result.heightPx),
  };
  const shown = foldAngle(result.angleDeg, result.kind === "triangle" ? 180 : 90);
  return {
    shape,
    outlinePx: result.polygonPx,
    outlineMatMm,
    centerMatMm: center,
    widthMm,
    heightMm,
    angleDeg: shown,
    confidence: result.confidence,
    label: `${(widthMm / MAT_INCH_MM).toFixed(1)} x ${(heightMm / MAT_INCH_MM).toFixed(1)} in ${result.kind}, rotated ${Math.round(shown)} degrees`,
  };
}

export function simplifyPolygon(points: readonly Point2[], limit = 16): Point2[] {
  if (points.length <= limit) return [...points];
  const out: Point2[] = [];
  for (let i = 0; i < limit; i++) {
    const index = Math.round((i * (points.length - 1)) / (limit - 1));
    out.push(points[index]!);
  }
  return out;
}
