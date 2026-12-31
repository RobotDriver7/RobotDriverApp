import type { Polyline } from "./image-gcode";

export interface FillOptions {
  intervalMm: number;
  angleDeg: number;
  bidirectional: boolean;
  overscanMm: number;
}

function closed(line: Polyline): boolean {
  if (line.points.length < 3) return false;
  const first = line.points[0]!;
  const last = line.points[line.points.length - 1]!;
  return Math.hypot(first.x - last.x, first.y - last.y) < 0.2;
}

function rotate(point: { x: number; y: number }, rad: number): { x: number; y: number } {
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return { x: point.x * cos - point.y * sin, y: point.x * sin + point.y * cos };
}

/** Hatch closed outlines. Open strokes are left unchanged and returned after the fill. */
export function fillPolylines(lines: readonly Polyline[], options: FillOptions): Polyline[] {
  const interval = Math.max(0.05, options.intervalMm || 0.15);
  const overscan = Math.max(0, options.overscanMm || 0);
  const rad = ((options.angleDeg || 0) * Math.PI) / 180;
  const shapes = lines.filter(closed).map((line) => line.points.slice(0, -1).map((point) => rotate(point, -rad)));
  const open = lines.filter((line) => !closed(line)).map((line) => ({ points: line.points.map((point) => ({ ...point })) }));
  if (!shapes.length) return open;

  let minY = Infinity;
  let maxY = -Infinity;
  for (const shape of shapes) {
    for (const point of shape) {
      minY = Math.min(minY, point.y);
      maxY = Math.max(maxY, point.y);
    }
  }

  const filled: Polyline[] = [];
  let row = 0;
  for (let y = minY + interval / 2; y < maxY; y += interval) {
    const hits: number[] = [];
    for (const shape of shapes) {
      for (let i = 0; i < shape.length; i++) {
        const a = shape[i]!;
        const b = shape[(i + 1) % shape.length]!;
        if ((a.y <= y && b.y > y) || (b.y <= y && a.y > y)) {
          const t = (y - a.y) / (b.y - a.y || 1);
          hits.push(a.x + (b.x - a.x) * t);
        }
      }
    }
    hits.sort((a, b) => a - b);
    const reverse = options.bidirectional && row % 2 === 1;
    for (let i = 0; i + 1 < hits.length; i += 2) {
      let x0 = hits[i]! - overscan;
      let x1 = hits[i + 1]! + overscan;
      if (reverse) [x0, x1] = [x1, x0];
      const start = rotate({ x: x0, y }, rad);
      const end = rotate({ x: x1, y }, rad);
      filled.push({ points: [start, end] });
    }
    row += 1;
  }
  return [...filled, ...open];
}
