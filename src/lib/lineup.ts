import type { Point2 } from "./contour";
import { shapeCenter, type CenterMode, type ShapeDetection } from "./shape";
import type { JobPlacement } from "./placement";

function pointInPolygon(point: Point2, polygon: readonly Point2[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i]!;
    const b = polygon[j]!;
    const intersect = a.y > point.y !== b.y > point.y && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y || 1e-12) + a.x;
    if (intersect) inside = !inside;
  }
  return inside;
}

function distanceToSegment(point: Point2, a: Point2, b: Point2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / length2));
  return Math.hypot(point.x - (a.x + t * dx), point.y - (a.y + t * dy));
}

function insideWithMargin(point: Point2, polygon: readonly Point2[], margin: number): boolean {
  if (!pointInPolygon(point, polygon)) return false;
  for (let i = 0; i < polygon.length; i++) {
    if (distanceToSegment(point, polygon[i]!, polygon[(i + 1) % polygon.length]!) < margin) return false;
  }
  return true;
}

function designCorners(center: Point2, width: number, height: number, rotationDeg: number): Point2[] {
  const rad = (rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const hw = width / 2;
  const hh = height / 2;
  return [
    [-hw, -hh],
    [hw, -hh],
    [hw, hh],
    [-hw, hh],
  ].map(([x, y]) => ({
    x: center.x + x! * cos - y! * sin,
    y: center.y + x! * sin + y! * cos,
  }));
}

function fitsPolygon(center: Point2, width: number, height: number, rotationDeg: number, outline: readonly Point2[], margin: number): boolean {
  const corners = designCorners(center, width, height, rotationDeg);
  const samples = [...corners];
  for (let i = 0; i < corners.length; i++) {
    const a = corners[i]!;
    const b = corners[(i + 1) % corners.length]!;
    samples.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  }
  return samples.every((point) => insideWithMargin(point, outline, margin));
}

function designRotation(shape: ShapeDetection, designWidth: number, designHeight: number): number {
  if (shape.kind === "circle") return 0;
  if (shape.kind === "triangle") return shape.angleDeg - 90;
  const longAxis = shape.angleDeg;
  if (designWidth >= designHeight) return longAxis;
  return longAxis + 90;
}

function maxScaleInside(
  shape: ShapeDetection,
  center: Point2,
  designWidth: number,
  designHeight: number,
  rotationDeg: number,
  margin: number,
): number {
  if (shape.kind === "circle" && shape.radius) {
    const halfDiag = Math.hypot(designWidth, designHeight) / 2;
    return Math.max(0, (shape.radius - margin) / Math.max(halfDiag, 1e-6));
  }
  if (shape.kind === "oval") {
    const a = Math.max(0.5, shape.width / 2 - margin);
    const b = Math.max(0.5, shape.height / 2 - margin);
    let lo = 0;
    let hi = 4;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      const corners = designCorners(center, designWidth * mid, designHeight * mid, rotationDeg);
      const ok = corners.every((point) => {
        const rad = (-shape.angleDeg * Math.PI) / 180;
        const dx = point.x - center.x;
        const dy = point.y - center.y;
        const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
        const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
        return (lx * lx) / (a * a) + (ly * ly) / (b * b) <= 1;
      });
      if (ok) lo = mid;
      else hi = mid;
    }
    return lo;
  }
  if (shape.kind === "square" || shape.kind === "rectangle") {
    const availW = Math.max(1, shape.width - margin * 2);
    const availH = Math.max(1, shape.height - margin * 2);
    const alignedW = designWidth >= designHeight ? availW : availH;
    const alignedH = designWidth >= designHeight ? availH : availW;
    return Math.min(alignedW / designWidth, alignedH / designHeight);
  }
  let lo = 0;
  let hi = 4;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (fitsPolygon(center, designWidth * mid, designHeight * mid, rotationDeg, shape.outline, margin)) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** Center, rotate, and scale a design so it sits inside the detected workpiece. */
export function fitDesignToShape(
  shape: ShapeDetection,
  designWidth: number,
  designHeight: number,
  margin: number,
  centerMode: CenterMode = "centroid",
): JobPlacement | null {
  if (designWidth <= 0 || designHeight <= 0) return null;
  const center = shapeCenter(shape, centerMode);
  const rotationDeg = designRotation(shape, designWidth, designHeight);
  const scale = maxScaleInside(shape, center, designWidth, designHeight, rotationDeg, Math.max(0, margin));
  if (!(scale > 0)) return null;
  return {
    centerX: center.x,
    centerY: center.y,
    widthMm: designWidth * scale,
    heightMm: designHeight * scale,
    rotationDeg,
  };
}
