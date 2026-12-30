import { fitHomography, invertHomography, applyHomography, type Homography } from "./calibration";
import type { Point2 } from "./contour";

export const MAT_INCH_MM = 25.4;
export const MAT_WIDTH_IN = 8;
export const MAT_HEIGHT_IN = 6;
export const MAT_WIDTH_MM = MAT_WIDTH_IN * MAT_INCH_MM;
export const MAT_HEIGHT_MM = MAT_HEIGHT_IN * MAT_INCH_MM;

export interface RgbaImage {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export interface SynthMatOptions {
  width?: number;
  height?: number;
  /** Mat rotation in the image, degrees clockwise. */
  rotationDeg?: number;
  /** 0 is a straight view; 1 pulls the far edge inward. */
  perspective?: number;
  workpiece?: {
    xIn: number;
    yIn: number;
    wIn: number;
    hIn: number;
    angleDeg?: number;
    color?: [number, number, number];
    kind?: "square" | "rectangle" | "circle" | "oval" | "triangle";
  };
  hideAngles?: boolean;
  /** Soft lighting, sensor noise, and wood grain for the mock camera photo. */
  photo?: boolean;
}

function setPx(image: RgbaImage, x: number, y: number, r: number, g: number, b: number): void {
  if (x < 0 || y < 0 || x >= image.width || y >= image.height) return;
  const i = (y * image.width + x) * 4;
  image.data[i] = r;
  image.data[i + 1] = g;
  image.data[i + 2] = b;
  image.data[i + 3] = 255;
}

function matCorners(options: Required<Pick<SynthMatOptions, "width" | "height" | "rotationDeg" | "perspective">>): Point2[] {
  const cx = options.width / 2;
  const cy = options.height / 2;
  const long = Math.min(options.width, options.height) * 0.78;
  const short = long * (MAT_HEIGHT_MM / MAT_WIDTH_MM);
  const rad = (options.rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const local: Point2[] = [
    { x: -long / 2, y: short / 2 },
    { x: long / 2, y: short / 2 },
    { x: long / 2, y: -short / 2 },
    { x: -long / 2, y: -short / 2 },
  ];
  const pull = options.perspective * long * 0.18;
  local[0]!.x += pull;
  local[1]!.x -= pull;
  local[0]!.y -= pull * 0.35;
  local[1]!.y -= pull * 0.35;
  return local.map((point) => ({
    x: cx + point.x * cos - point.y * sin,
    y: cy + point.x * sin + point.y * cos,
  }));
}

function nearLine(value: number, spacing: number, tol: number): boolean {
  const nearest = Math.round(value / spacing) * spacing;
  return Math.abs(value - nearest) <= tol;
}

function nearAngle(x: number, y: number, tol: number): boolean {
  const ox = MAT_INCH_MM;
  const oy = MAT_INCH_MM;
  const dx = x - ox;
  const dy = y - oy;
  if (dx < -1 || dy < -1) return false;
  const dist = Math.hypot(dx, dy);
  if (dist < 2) return false;
  for (const deg of [30, 45, 60]) {
    const rad = (deg * Math.PI) / 180;
    const cross = Math.abs(dx * Math.sin(rad) - dy * Math.cos(rad));
    const along = dx * Math.cos(rad) + dy * Math.sin(rad);
    if (along > 0 && cross <= tol) return true;
  }
  return false;
}

function inWorkpiece(
  xMm: number,
  yMm: number,
  piece: NonNullable<SynthMatOptions["workpiece"]>,
): boolean {
  const cx = (piece.xIn + piece.wIn / 2) * MAT_INCH_MM;
  const cy = (piece.yIn + piece.hIn / 2) * MAT_INCH_MM;
  const rad = ((piece.angleDeg ?? 0) * Math.PI) / 180;
  const dx = xMm - cx;
  const dy = yMm - cy;
  const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
  const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
  const hw = (piece.wIn * MAT_INCH_MM) / 2;
  const hh = (piece.hIn * MAT_INCH_MM) / 2;
  const kind = piece.kind ?? (Math.abs(piece.wIn - piece.hIn) < 0.05 ? "square" : "rectangle");
  if (kind === "circle") return Math.hypot(lx, ly) <= Math.min(hw, hh);
  if (kind === "oval") return (lx * lx) / (hw * hw) + (ly * ly) / (hh * hh) <= 1;
  if (kind === "triangle") {
    const verts = [
      { x: 0, y: -hh },
      { x: hw, y: hh },
      { x: -hw, y: hh },
    ];
    const sign = (a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }) =>
      (a.x - c.x) * (b.y - c.y) - (b.x - c.x) * (a.y - c.y);
    const p = { x: lx, y: ly };
    const b1 = sign(p, verts[0]!, verts[1]!) < 0;
    const b2 = sign(p, verts[1]!, verts[2]!) < 0;
    const b3 = sign(p, verts[2]!, verts[0]!) < 0;
    return b1 === b2 && b2 === b3;
  }
  return Math.abs(lx) <= hw && Math.abs(ly) <= hh;
}

function hashNoise(x: number, y: number): number {
  const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return n - Math.floor(n);
}

/** Render a green 8×6 inch mat, optionally rotated and in perspective, with a workpiece. */
export function renderMat(options: SynthMatOptions = {}): RgbaImage & { matToPixel: Homography } {
  const width = options.width ?? 640;
  const height = options.height ?? 480;
  const rotationDeg = options.rotationDeg ?? 0;
  const perspective = options.perspective ?? 0;
  const image: RgbaImage = { width, height, data: new Uint8ClampedArray(width * height * 4) };
  for (let i = 0; i < image.data.length; i += 4) {
    image.data[i] = 28;
    image.data[i + 1] = 24;
    image.data[i + 2] = 22;
    image.data[i + 3] = 255;
  }
  const corners = matCorners({ width, height, rotationDeg, perspective });
  const matToPixel = fitHomography([
    { pixel: { x: 0, y: 0 }, arm: corners[0]! },
    { pixel: { x: MAT_WIDTH_MM, y: 0 }, arm: corners[1]! },
    { pixel: { x: MAT_WIDTH_MM, y: MAT_HEIGHT_MM }, arm: corners[2]! },
    { pixel: { x: 0, y: MAT_HEIGHT_MM }, arm: corners[3]! },
  ]);
  if (!matToPixel) throw new Error("Could not build the synthetic mat map");
  const pixelToMat = invertHomography(matToPixel);
  if (!pixelToMat) throw new Error("Could not invert the synthetic mat map");
  const lineTol = 0.7;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const mat = applyHomography(pixelToMat, { x, y });
      if (!mat) continue;
      if (mat.x < -1 || mat.y < -1 || mat.x > MAT_WIDTH_MM + 1 || mat.y > MAT_HEIGHT_MM + 1) continue;
      const inside = mat.x >= 0 && mat.y >= 0 && mat.x <= MAT_WIDTH_MM && mat.y <= MAT_HEIGHT_MM;
      if (!inside) continue;
      let r = 36;
      let g = 132;
      let b = 78;
      const inch = MAT_INCH_MM;
      const onInch = nearLine(mat.x, inch, lineTol) || nearLine(mat.y, inch, lineTol);
      const mid =
        mat.x > inch && mat.x < MAT_WIDTH_MM - inch && mat.y > inch && mat.y < MAT_HEIGHT_MM - inch;
      const onHalf = mid && (nearLine(mat.x, inch / 2, lineTol * 0.8) || nearLine(mat.y, inch / 2, lineTol * 0.8));
      const onAngle = !options.hideAngles && nearAngle(mat.x, mat.y, 0.85);
      const edge = Math.min(mat.x, mat.y, MAT_WIDTH_MM - mat.x, MAT_HEIGHT_MM - mat.y);
      const onRuler = edge <= 3.2;
      const tick =
        edge <= 6.5 &&
        (nearLine(mat.x, MAT_INCH_MM / 8, 0.35) || nearLine(mat.y, MAT_INCH_MM / 8, 0.35));
      if (onInch || onHalf || onAngle || onRuler || tick) {
        r = 236;
        g = 240;
        b = 232;
      }
      const onPiece = Boolean(options.workpiece && inWorkpiece(mat.x, mat.y, options.workpiece));
      if (onPiece && options.workpiece) {
        const color = options.workpiece.color ?? [92, 62, 40];
        r = color[0];
        g = color[1];
        b = color[2];
        if (options.photo) {
          const grain = Math.sin(mat.x * 0.35 + Math.sin(mat.y * 0.08) * 2) * 8 + (hashNoise(x, y) - 0.5) * 10;
          r = Math.max(0, Math.min(255, r + grain));
          g = Math.max(0, Math.min(255, g + grain * 0.7));
          b = Math.max(0, Math.min(255, b + grain * 0.45));
        }
      }
      if (options.photo) {
        const light = 0.9 + 0.16 * (1 - y / height) + 0.05 * Math.sin(x / 90);
        const noise = (hashNoise(x * 1.7, y * 1.3) - 0.5) * 7;
        r = Math.max(0, Math.min(255, r * light + noise));
        g = Math.max(0, Math.min(255, g * light + noise));
        b = Math.max(0, Math.min(255, b * light + noise * 0.8));
      }
      setPx(image, x, y, r, g, b);
    }
  }
  return { ...image, matToPixel };
}

export const MOCK_PHOTO_WORKPIECE = {
  xIn: 2.4,
  yIn: 1.7,
  wIn: 3,
  hIn: 3,
  angleDeg: 12,
  color: [196, 154, 104] as [number, number, number],
  kind: "square" as const,
};

/** Clean top-down mock camera photo of the 8×6 inch mat and a light wood square. */
export function renderPhotoMat(options: SynthMatOptions = {}): RgbaImage & { matToPixel: Homography } {
  return renderMat({
    width: 640,
    height: 480,
    rotationDeg: 8,
    perspective: 0.22,
    workpiece: MOCK_PHOTO_WORKPIECE,
    ...options,
    photo: true,
  });
}
