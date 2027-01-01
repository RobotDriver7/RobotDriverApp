import type { Point2 } from "./contour";
import type { ShapeTemplate } from "./shape-template";

export interface ShapeMatch {
  score: number;
  angleDeg: number;
  scale: number;
}

function centroid(points: readonly Point2[]): Point2 {
  const count = Math.max(1, points.length);
  return {
    x: points.reduce((sum, point) => sum + point.x, 0) / count,
    y: points.reduce((sum, point) => sum + point.y, 0) / count,
  };
}

function span(points: readonly Point2[]): number {
  const box = points.reduce(
    (acc, point) => ({
      minX: Math.min(acc.minX, point.x),
      minY: Math.min(acc.minY, point.y),
      maxX: Math.max(acc.maxX, point.x),
      maxY: Math.max(acc.maxY, point.y),
    }),
    { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity },
  );
  return Math.max(box.maxX - box.minX, box.maxY - box.minY, 1e-6);
}

function normalize(points: readonly Point2[]): Point2[] {
  const center = centroid(points);
  const size = span(points);
  return points.map((point) => ({ x: (point.x - center.x) / size, y: (point.y - center.y) / size }));
}

function resample(points: readonly Point2[], count: number): Point2[] {
  if (points.length === 0) return [];
  const closed = [...points, points[0]!];
  const lengths = [0];
  for (let i = 1; i < closed.length; i++) {
    lengths.push(lengths[i - 1]! + Math.hypot(closed[i]!.x - closed[i - 1]!.x, closed[i]!.y - closed[i - 1]!.y));
  }
  const total = lengths[lengths.length - 1] || 1;
  const out: Point2[] = [];
  for (let i = 0; i < count; i++) {
    const target = (i / count) * total;
    let edge = 1;
    while (edge < lengths.length - 1 && lengths[edge]! < target) edge += 1;
    const start = lengths[edge - 1]!;
    const end = lengths[edge]!;
    const t = end === start ? 0 : (target - start) / (end - start);
    const a = closed[edge - 1]!;
    const b = closed[edge]!;
    out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  }
  return out;
}

function rotate(points: readonly Point2[], deg: number): Point2[] {
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return points.map((point) => ({ x: point.x * cos - point.y * sin, y: point.x * sin + point.y * cos }));
}

function meanDistance(a: readonly Point2[], b: readonly Point2[]): number {
  let best = Infinity;
  for (let shift = 0; shift < a.length; shift++) {
    let sum = 0;
    for (let i = 0; i < a.length; i++) {
      const left = a[i]!;
      const right = b[(i + shift) % b.length]!;
      sum += Math.hypot(left.x - right.x, left.y - right.y);
    }
    best = Math.min(best, sum / a.length);
  }
  return best;
}

/** Compare a design outline with a detected outline. Score is 0 to 1. */
export function matchShape(template: ShapeTemplate, detected: readonly Point2[]): ShapeMatch {
  if (template.points.length < 3 || detected.length < 3) return { score: 0, angleDeg: 0, scale: 1 };
  const left = resample(normalize(template.points), 16);
  const right = resample(normalize(detected), 16);
  let best = { score: 0, angleDeg: 0, scale: span(detected) / span(template.points) };
  for (let deg = 0; deg < 180; deg += 5) {
    const turned = rotate(left, deg);
    const distance = Math.min(meanDistance(turned, right), meanDistance(turned, right.map((point) => ({ x: -point.x, y: point.y }))));
    const score = Math.max(0, 1 - distance / 0.45);
    if (score > best.score) best = { score, angleDeg: deg, scale: best.scale };
  }
  return best;
}

export const SHAPE_MATCH_MIN = 0.62;
