import type { Point2 } from "./contour";
import type { Polyline } from "./image-gcode";
import type { ShapeKind } from "./shape";

export const SHAPE_POINT_LIMIT = 12;
export const SHAPE_LINE_LIMIT = 120;

export interface ShapeTemplate {
  kind: ShapeKind;
  /** Outline in design millimetres, origin at the design centre. */
  points: Point2[];
  widthMm: number;
  heightMm: number;
}

function bounds(points: readonly Point2[]): { minX: number; minY: number; maxX: number; maxY: number } {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const point of points) {
    minX = Math.min(minX, point.x);
    minY = Math.min(minY, point.y);
    maxX = Math.max(maxX, point.x);
    maxY = Math.max(maxY, point.y);
  }
  return { minX, minY, maxX, maxY };
}

function cross(origin: Point2, a: Point2, b: Point2): number {
  return (a.x - origin.x) * (b.y - origin.y) - (a.y - origin.y) * (b.x - origin.x);
}

/** Outer hull of the design. A photo or a filled drawing uses its rectangle. */
export function convexHull(points: readonly Point2[]): Point2[] {
  const unique = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  if (unique.length <= 2) return unique;
  const lower: Point2[] = [];
  for (const point of unique) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, point) <= 0) lower.pop();
    lower.push(point);
  }
  const upper: Point2[] = [];
  for (let i = unique.length - 1; i >= 0; i--) {
    const point = unique[i]!;
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, point) <= 0) upper.pop();
    upper.push(point);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

export function simplifyOutline(points: readonly Point2[], limit = SHAPE_POINT_LIMIT): Point2[] {
  if (points.length <= limit) return points.map((point) => ({ x: point.x, y: point.y }));
  const out: Point2[] = [];
  for (let i = 0; i < limit; i++) {
    const index = Math.round((i * (points.length - 1)) / (limit - 1));
    out.push({ x: points[index]!.x, y: points[index]!.y });
  }
  return out;
}

function classify(points: readonly Point2[], width: number, height: number): ShapeKind {
  if (points.length === 3) return "triangle";
  const ratio = Math.max(width, height) / Math.max(1e-6, Math.min(width, height));
  if (points.length <= 6 && ratio < 1.18) return "square";
  if (points.length <= 6) return "rectangle";
  if (ratio < 1.18) return "circle";
  return "oval";
}

function centered(points: readonly Point2[]): { points: Point2[]; widthMm: number; heightMm: number } {
  const box = bounds(points);
  const cx = (box.minX + box.maxX) / 2;
  const cy = (box.minY + box.maxY) / 2;
  return {
    points: points.map((point) => ({ x: point.x - cx, y: point.y - cy })),
    widthMm: Math.max(1, box.maxX - box.minX),
    heightMm: Math.max(1, box.maxY - box.minY),
  };
}

/** Build the small outline the camera matches. Lines come from the design file. */
export function designShapeTemplate(
  lines: readonly Polyline[] | null,
  widthMm: number,
  heightMm: number,
): ShapeTemplate {
  const raw: Point2[] = [];
  for (const line of lines ?? []) {
    for (const point of line.points) raw.push({ x: point.x, y: point.y });
  }
  const outline = raw.length >= 3
    ? simplifyOutline(convexHull(raw))
    : [
        { x: 0, y: 0 },
        { x: widthMm, y: 0 },
        { x: widthMm, y: heightMm },
        { x: 0, y: heightMm },
      ];
  const fitted = centered(outline);
  return {
    kind: classify(fitted.points, fitted.widthMm, fitted.heightMm),
    points: fitted.points,
    widthMm: fitted.widthMm,
    heightMm: fitted.heightMm,
  };
}

function unitPoint(point: Point2, widthMm: number, heightMm: number): { x: number; y: number } {
  const span = Math.max(widthMm, heightMm, 1);
  return {
    x: Math.round((point.x / span) * 1000),
    y: Math.round((point.y / span) * 1000),
  };
}

/** Short arm commands. Each line stays under the camera UART limit and the Bluetooth-sized budget. */
export function templateCommandLines(template: ShapeTemplate): string[] {
  const lines = ["M118 P0 CAMTPL B"];
  template.points.forEach((point, index) => {
    const unit = unitPoint(point, template.widthMm, template.heightMm);
    lines.push(`M118 P0 CAMTPL P ${index} ${unit.x} ${unit.y}`);
  });
  lines.push(`M118 P0 CAMTPL E ${template.kind} ${Math.round(template.widthMm * 10)} ${Math.round(template.heightMm * 10)}`);
  for (const line of lines) {
    if (line.length > SHAPE_LINE_LIMIT) throw new Error("Shape template line is too long for the arm link.");
  }
  return lines;
}
