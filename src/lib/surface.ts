import type { Point2 } from "./contour";
import { MAT_INCH_MM } from "./mat-synth";
import type { MatTeachPoint } from "./mat-pose";

export interface MatPlane {
  /** Z = a*x + b*y + c, arm millimetres. */
  a: number;
  b: number;
  c: number;
  tiltDeg: number;
  spreadMm: number;
  rmsMm: number;
  tilted: boolean;
  message: string;
}

export const TILT_FLAG_DEG = 1.5;
export const TILT_FLAG_SPREAD_MM = 2;

/** Fit the mat plane from the registered ruler corners. */
export function fitMatPlane(points: readonly MatTeachPoint[]): MatPlane | null {
  const used = points.filter((point) => !point.skipped && point.z != null && Number.isFinite(point.z));
  if (used.length < 3) return null;
  // Least squares for z = a x + b y + c.
  let sxx = 0;
  let sxy = 0;
  let sx = 0;
  let syy = 0;
  let sy = 0;
  let sxz = 0;
  let syz = 0;
  let sz = 0;
  const n = used.length;
  for (const point of used) {
    const x = point.arm.x;
    const y = point.arm.y;
    const z = point.z!;
    sxx += x * x;
    sxy += x * y;
    sx += x;
    syy += y * y;
    sy += y;
    sxz += x * z;
    syz += y * z;
    sz += z;
  }
  const solved = solve3(
    [
      [sxx, sxy, sx],
      [sxy, syy, sy],
      [sx, sy, n],
    ],
    [sxz, syz, sz],
  );
  if (!solved) return null;
  const [a, b, c] = solved;
  const zs = used.map((point) => point.z!);
  const spreadMm = Math.max(...zs) - Math.min(...zs);
  let err = 0;
  for (const point of used) {
    const predicted = a * point.arm.x + b * point.arm.y + c;
    err += (predicted - point.z!) ** 2;
  }
  const rmsMm = Math.sqrt(err / n);
  const tiltDeg = (Math.atan(Math.hypot(a, b)) * 180) / Math.PI;
  const tilted = tiltDeg > TILT_FLAG_DEG || spreadMm > TILT_FLAG_SPREAD_MM;
  const message = tilted
    ? `Mat is tilted ${tiltDeg.toFixed(2)}° (corner Z spread ${spreadMm.toFixed(2)} mm). Level the mat or the corner stop before burning.`
    : `Mat plane tilt ${tiltDeg.toFixed(2)}°, corner Z spread ${spreadMm.toFixed(2)} mm.`;
  return { a, b, c, tiltDeg, spreadMm, rmsMm, tilted, message };
}

function solve3(matrix: number[][], values: number[]): [number, number, number] | null {
  const a = matrix.map((row, i) => [...row, values[i]!]);
  for (let col = 0; col < 3; col++) {
    let pivot = col;
    for (let row = col + 1; row < 3; row++) {
      if (Math.abs(a[row]![col]!) > Math.abs(a[pivot]![col]!)) pivot = row;
    }
    if (Math.abs(a[pivot]![col]!) < 1e-9) return null;
    [a[col], a[pivot]] = [a[pivot]!, a[col]!];
    const div = a[col]![col]!;
    for (let j = col; j <= 3; j++) a[col]![j]! /= div;
    for (let row = 0; row < 3; row++) {
      if (row === col) continue;
      const factor = a[row]![col]!;
      for (let j = col; j <= 3; j++) a[row]![j]! -= factor * a[col]![j]!;
    }
  }
  return [a[0]![3]!, a[1]![3]!, a[2]![3]!];
}

export function planeZ(plane: MatPlane, arm: Point2): number {
  return plane.a * arm.x + plane.b * arm.y + plane.c;
}

export function heightToMm(value: number, unit: "mm" | "in"): number {
  return unit === "in" ? value * MAT_INCH_MM : value;
}

/**
 * Focused laser Z. Higher Z is above the mat.
 * mat surface Z + workpiece height + laser focus distance.
 */
export function workZFromSurface(surfaceZ: number, workpieceHeightMm: number, focusDistanceMm: number): number {
  return surfaceZ + Math.max(0, workpieceHeightMm) + focusDistanceMm;
}

export function surfaceNote(plane: MatPlane, surfaceZ: number, heightMm: number, focusMm: number, workZ: number): string {
  return `${plane.message} Surface Z ${surfaceZ.toFixed(2)} + height ${heightMm.toFixed(2)} + focus ${focusMm.toFixed(2)} = work Z ${workZ.toFixed(2)}.`;
}
