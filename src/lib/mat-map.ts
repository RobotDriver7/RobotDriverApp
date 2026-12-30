import { applyHomography, invertHomography, type Homography } from "./calibration";
import type { Point2 } from "./contour";
import { reachable } from "./envelope";
import { armToMatMm, matMmToArm, type MatPose } from "./mat-pose";
import { MAT_HEIGHT_IN, MAT_HEIGHT_MM, MAT_INCH_MM, MAT_WIDTH_IN, MAT_WIDTH_MM, type RgbaImage } from "./mat-synth";
import type { JobPlacement } from "./placement";
import { designPointToArm } from "./placement";
import type { ShapeDetection, ShapeKind } from "./shape";

export const MAP_PX_PER_INCH = 72;

export interface MatMapInput {
  base: RgbaImage;
  outlineMatMm: Point2[];
  placement: JobPlacement | null;
  designLines: { points: Point2[] }[] | null;
  designSize: { width: number; height: number } | null;
  pose: MatPose | null;
  workZ: number;
  stopInch: Point2 | null;
}

export function mapSize(): { width: number; height: number } {
  return { width: MAT_WIDTH_IN * MAP_PX_PER_INCH, height: MAT_HEIGHT_IN * MAP_PX_PER_INCH };
}

export function matMmToMap(mat: Point2, width: number, height: number): Point2 {
  return {
    x: (mat.x / MAT_WIDTH_MM) * width,
    y: height - (mat.y / MAT_HEIGHT_MM) * height,
  };
}

export function mapToMatMm(pixel: Point2, width: number, height: number): Point2 {
  return {
    x: (pixel.x / width) * MAT_WIDTH_MM,
    y: ((height - pixel.y) / height) * MAT_HEIGHT_MM,
  };
}

function sampleBilinear(photo: RgbaImage, x: number, y: number): [number, number, number] {
  const x0 = Math.max(0, Math.min(photo.width - 1, Math.floor(x)));
  const y0 = Math.max(0, Math.min(photo.height - 1, Math.floor(y)));
  const x1 = Math.min(photo.width - 1, x0 + 1);
  const y1 = Math.min(photo.height - 1, y0 + 1);
  const tx = Math.max(0, Math.min(1, x - x0));
  const ty = Math.max(0, Math.min(1, y - y0));
  const at = (px: number, py: number, channel: number) => photo.data[(py * photo.width + px) * 4 + channel]!;
  const mix = (channel: number) => {
    const a = at(x0, y0, channel) * (1 - tx) + at(x1, y0, channel) * tx;
    const b = at(x0, y1, channel) * (1 - tx) + at(x1, y1, channel) * tx;
    return a * (1 - ty) + b * ty;
  };
  return [mix(0), mix(1), mix(2)];
}

/** Warp the camera photo onto the 8×6 inch mat. */
export function rectifyMat(photo: RgbaImage, pixelToMat: Homography): RgbaImage {
  const { width, height } = mapSize();
  const matToPixel = invertHomography(pixelToMat);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const mat = mapToMatMm({ x: x + 0.5, y: y + 0.5 }, width, height);
      const src = matToPixel ? applyHomography(matToPixel, mat) : null;
      const i = (y * width + x) * 4;
      if (!src || src.x < -1 || src.y < -1 || src.x > photo.width || src.y > photo.height) {
        data[i] = 24;
        data[i + 1] = 70;
        data[i + 2] = 48;
        data[i + 3] = 255;
        continue;
      }
      const [r, g, b] = sampleBilinear(photo, src.x, src.y);
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = 255;
    }
  }
  return { width, height, data };
}

export function blankMatMap(): RgbaImage {
  const { width, height } = mapSize();
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 36;
    data[i + 1] = 122;
    data[i + 2] = 74;
    data[i + 3] = 255;
  }
  return { width, height, data };
}

function stroke(ctx: CanvasRenderingContext2D, points: Point2[], color: string, width: number, close = false): void {
  if (points.length < 2) return;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(points[0]!.x, points[0]!.y);
  for (const point of points) ctx.lineTo(point.x, point.y);
  if (close) ctx.closePath();
  ctx.stroke();
}

function drawGrid(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  ctx.strokeStyle = "rgba(255,255,255,0.38)";
  ctx.lineWidth = 1;
  for (let half = 1; half < MAT_WIDTH_IN * 2; half++) {
    if (half % 2 === 0) continue;
    const x = (half / (MAT_WIDTH_IN * 2)) * width;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let half = 1; half < MAT_HEIGHT_IN * 2; half++) {
    if (half % 2 === 0) continue;
    const y = height - (half / (MAT_HEIGHT_IN * 2)) * height;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(255,255,255,0.95)";
  ctx.fillStyle = "#f4fff8";
  ctx.font = "600 12px Inter, sans-serif";
  ctx.lineWidth = 1.4;
  for (let inch = 0; inch <= MAT_WIDTH_IN; inch++) {
    const x = (inch / MAT_WIDTH_IN) * width;
    ctx.beginPath();
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, height);
    ctx.stroke();
    if (inch > 0 && inch < MAT_WIDTH_IN) ctx.fillText(String(inch), x + 4, height - 8);
  }
  for (let inch = 0; inch <= MAT_HEIGHT_IN; inch++) {
    const y = height - (inch / MAT_HEIGHT_IN) * height;
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(width, y + 0.5);
    ctx.stroke();
    if (inch > 0 && inch < MAT_HEIGHT_IN) ctx.fillText(String(inch), 6, y - 4);
  }
  const origin = matMmToMap({ x: MAT_INCH_MM, y: MAT_INCH_MM }, width, height);
  ctx.strokeStyle = "rgba(255, 214, 120, 0.9)";
  ctx.lineWidth = 1.2;
  for (const deg of [30, 45, 60]) {
    const rad = (deg * Math.PI) / 180;
    const reach = Math.hypot(MAT_WIDTH_MM, MAT_HEIGHT_MM);
    const end = matMmToMap(
      { x: MAT_INCH_MM + Math.cos(rad) * reach, y: MAT_INCH_MM + Math.sin(rad) * reach },
      width,
      height,
    );
    ctx.beginPath();
    ctx.moveTo(origin.x, origin.y);
    ctx.lineTo(end.x, end.y);
    ctx.stroke();
  }
}

function drawReachableEdge(ctx: CanvasRenderingContext2D, pose: MatPose, workZ: number, width: number, height: number): void {
  const step = 3;
  const cols = Math.ceil(width / step);
  const rows = Math.ceil(height / step);
  const flags = new Uint8Array(cols * rows);
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const arm = matMmToArm(pose, mapToMatMm({ x: col * step, y: row * step }, width, height));
      flags[row * cols + col] = reachable(arm.x, arm.y, workZ) ? 1 : 0;
    }
  }
  ctx.fillStyle = "rgba(180, 40, 40, 0.22)";
  ctx.strokeStyle = "#ff6b5a";
  ctx.lineWidth = 2;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const here = flags[row * cols + col]!;
      if (!here) ctx.fillRect(col * step, row * step, step, step);
      const right = col + 1 < cols ? flags[row * cols + col + 1]! : here;
      const down = row + 1 < rows ? flags[(row + 1) * cols + col]! : here;
      if (here !== right || here !== down) {
        ctx.beginPath();
        ctx.moveTo(col * step, row * step);
        ctx.lineTo(col * step + step, row * step + step);
        ctx.stroke();
      }
    }
  }
}

/** Draw the rectified mat, crisp grid, workpiece, design, and reachable edge. */
export function drawMatMap(ctx: CanvasRenderingContext2D, input: MatMapInput): void {
  const image = ctx.createImageData(input.base.width, input.base.height);
  image.data.set(input.base.data);
  ctx.putImageData(image, 0, 0);
  const { width, height } = input.base;
  drawGrid(ctx, width, height);
  if (input.pose) drawReachableEdge(ctx, input.pose, input.workZ, width, height);

  if (input.outlineMatMm.length > 2) {
    stroke(ctx, input.outlineMatMm.map((point) => matMmToMap(point, width, height)), "#7CFFB2", 2.2, true);
  }

  if (input.placement && input.pose) {
    const place = input.placement;
    const corners = [
      designPointToArm(0, 0, place),
      designPointToArm(place.widthMm, 0, place),
      designPointToArm(place.widthMm, place.heightMm, place),
      designPointToArm(0, place.heightMm, place),
    ].map((arm) => matMmToMap(armToMatMm(input.pose!, arm), width, height));
    stroke(ctx, corners, "#FFB020", 2, true);
    if (input.designLines && input.designSize) {
      for (const line of input.designLines) {
        const mapped = line.points.map((point) => {
          const arm = designPointToArm(
            (point.x / input.designSize!.width) * place.widthMm,
            (point.y / input.designSize!.height) * place.heightMm,
            place,
          );
          return matMmToMap(armToMatMm(input.pose!, arm), width, height);
        });
        stroke(ctx, mapped, "#FF8A3D", 1.4);
      }
    }
  }

  if (input.stopInch) {
    const stop = matMmToMap({ x: input.stopInch.x * MAT_INCH_MM, y: input.stopInch.y * MAT_INCH_MM }, width, height);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(stop.x, stop.y - 18);
    ctx.lineTo(stop.x, stop.y);
    ctx.lineTo(stop.x + 18, stop.y);
    ctx.stroke();
  }
}

export interface ManualPiece {
  kind: "square" | "rectangle" | "circle";
  widthIn: number;
  heightIn: number;
  stopX: number;
  stopY: number;
}

/** Workpiece outline in mat millimetres, lower-left corner against the stop. */
export function manualOutline(piece: ManualPiece): Point2[] {
  const x0 = piece.stopX * MAT_INCH_MM;
  const y0 = piece.stopY * MAT_INCH_MM;
  const w = Math.max(0.2, piece.widthIn) * MAT_INCH_MM;
  const h = (piece.kind === "square" || piece.kind === "circle" ? Math.max(0.2, piece.widthIn) : Math.max(0.2, piece.heightIn)) * MAT_INCH_MM;
  if (piece.kind === "circle") {
    const cx = x0 + w / 2;
    const cy = y0 + h / 2;
    const r = w / 2;
    return Array.from({ length: 48 }, (_, index) => {
      const rad = (index / 48) * Math.PI * 2;
      return { x: cx + Math.cos(rad) * r, y: cy + Math.sin(rad) * r };
    });
  }
  return [
    { x: x0, y: y0 },
    { x: x0 + w, y: y0 },
    { x: x0 + w, y: y0 + h },
    { x: x0, y: y0 + h },
  ];
}

export function outlineCenter(outline: readonly Point2[]): Point2 {
  const xs = outline.map((point) => point.x);
  const ys = outline.map((point) => point.y);
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
}

export function outlineReadout(outline: readonly Point2[], rotationDeg: number, sizeMm?: { width: number; height: number }): string {
  if (outline.length < 3) return "";
  const center = outlineCenter(outline);
  const xs = outline.map((point) => point.x);
  const ys = outline.map((point) => point.y);
  const w = (sizeMm?.width ?? Math.max(...xs) - Math.min(...xs)) / MAT_INCH_MM;
  const h = (sizeMm?.height ?? Math.max(...ys) - Math.min(...ys)) / MAT_INCH_MM;
  return `Center ${ (center.x / MAT_INCH_MM).toFixed(2) }, ${ (center.y / MAT_INCH_MM).toFixed(2) } in · ${w.toFixed(2)} × ${h.toFixed(2)} in · ${Math.round(rotationDeg)}°`;
}

export function shapeFromManual(piece: ManualPiece, outlineMatMm: Point2[]): ShapeDetection {
  const center = outlineCenter(outlineMatMm);
  const width = piece.widthIn * MAT_INCH_MM;
  const height = (piece.kind === "rectangle" ? piece.heightIn : piece.widthIn) * MAT_INCH_MM;
  const kind: ShapeKind = piece.kind;
  return {
    kind,
    confidence: 1,
    outline: outlineMatMm,
    vertices: piece.kind === "circle" ? [] : outlineMatMm,
    centroid: center,
    incenter: center,
    width,
    height,
    radius: piece.kind === "circle" ? width / 2 : null,
    angleDeg: 0,
    area: piece.kind === "circle" ? Math.PI * (width / 2) ** 2 : width * height,
  };
}

/** Shrink a photo so mat detection stays responsive on a phone-sized image. */
export function downscaleImage(image: RgbaImage, maxSide = 720): { image: RgbaImage; scale: number } {
  const longest = Math.max(image.width, image.height);
  if (longest <= maxSide) return { image, scale: 1 };
  const scale = maxSide / longest;
  const width = Math.max(32, Math.round(image.width * scale));
  const height = Math.max(32, Math.round(image.height * scale));
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    const sy = Math.min(image.height - 1, Math.round((y + 0.5) / scale - 0.5));
    for (let x = 0; x < width; x++) {
      const sx = Math.min(image.width - 1, Math.round((x + 0.5) / scale - 0.5));
      const src = (sy * image.width + sx) * 4;
      const dst = (y * width + x) * 4;
      data[dst] = image.data[src]!;
      data[dst + 1] = image.data[src + 1]!;
      data[dst + 2] = image.data[src + 2]!;
      data[dst + 3] = 255;
    }
  }
  return { image: { width, height, data }, scale: width / image.width };
}

export function scaleHomographyToFull(map: Homography, scale: number): Homography {
  if (scale === 1) return map;
  const h = map.h.slice();
  h[0]! *= scale;
  h[1]! *= scale;
  h[3]! *= scale;
  h[4]! *= scale;
  h[6]! *= scale;
  h[7]! *= scale;
  return { h };
}
