import type { Point2 } from "./contour";

export interface CalibrationPair {
  pixel: Point2;
  arm: Point2;
}

export interface Homography {
  /** Row-major 3x3. */
  h: number[];
}

function solve(matrix: number[][], values: number[]): number[] | null {
  const n = values.length;
  const a = matrix.map((row, i) => [...row, values[i]!]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(a[row]![col]!) > Math.abs(a[pivot]![col]!)) pivot = row;
    }
    if (Math.abs(a[pivot]![col]!) < 1e-9) return null;
    [a[col], a[pivot]] = [a[pivot]!, a[col]!];
    const div = a[col]![col]!;
    for (let j = col; j <= n; j++) a[col]![j]! /= div;
    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = a[row]![col]!;
      for (let j = col; j <= n; j++) a[row]![j]! -= factor * a[col]![j]!;
    }
  }
  return a.map((row) => row[n]!);
}

/** Four or more point pairs. Uses the first four for a projective map. */
export function fitHomography(pairs: readonly CalibrationPair[]): Homography | null {
  if (pairs.length < 4) return null;
  const rows: number[][] = [];
  const values: number[] = [];
  for (let i = 0; i < 4; i++) {
    const { pixel, arm } = pairs[i]!;
    const x = pixel.x;
    const y = pixel.y;
    const u = arm.x;
    const v = arm.y;
    rows.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    values.push(u);
    rows.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    values.push(v);
  }
  const solved = solve(rows, values);
  if (!solved) return null;
  return { h: [...solved, 1] };
}

export function applyHomography(map: Homography, point: Point2): Point2 | null {
  const h = map.h;
  const w = h[6]! * point.x + h[7]! * point.y + h[8]!;
  if (Math.abs(w) < 1e-9) return null;
  return {
    x: (h[0]! * point.x + h[1]! * point.y + h[2]!) / w,
    y: (h[3]! * point.x + h[4]! * point.y + h[5]!) / w,
  };
}

export function invertHomography(map: Homography): Homography | null {
  const h = map.h;
  const a = h[0]!, b = h[1]!, c = h[2]!;
  const d = h[3]!, e = h[4]!, f = h[5]!;
  const g = h[6]!, i = h[7]!, j = h[8]!;
  const A = e * j - f * i;
  const B = c * i - b * j;
  const C = b * f - c * e;
  const D = f * g - d * j;
  const E = a * j - c * g;
  const F = c * d - a * f;
  const G = d * i - e * g;
  const H = b * g - a * i;
  const I = a * e - b * d;
  const det = a * A + b * D + c * G;
  if (Math.abs(det) < 1e-12) return null;
  return { h: [A / det, B / det, C / det, D / det, E / det, F / det, G / det, H / det, I / det] };
}

/** Apply `first`, then `second`. */
export function composeHomography(second: Homography, first: Homography): Homography {
  const a = second.h;
  const b = first.h;
  const h = new Array<number>(9);
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      h[row * 3 + col] =
        a[row * 3]! * b[col]! + a[row * 3 + 1]! * b[3 + col]! + a[row * 3 + 2]! * b[6 + col]!;
    }
  }
  const scale = h[8] || 1;
  return { h: h.map((value) => value / scale) };
}

export function mapPolygon(map: Homography, points: readonly Point2[]): Point2[] {
  const out: Point2[] = [];
  for (const point of points) {
    const mapped = applyHomography(map, point);
    if (mapped) out.push(mapped);
  }
  return out;
}
