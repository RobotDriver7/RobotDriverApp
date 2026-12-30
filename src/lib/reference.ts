import type { Point2 } from "./contour";

export interface ReferenceMark {
  x: number;
  y: number;
  z: number;
}

export interface SkewCalibration {
  /** Measured arm point for a known mark. */
  measured: Point2;
  /** Where that mark should have been. */
  expected: Point2;
  /** Optional second mark, used for rotation and scale. */
  measuredB?: Point2;
  expectedB?: Point2;
}

export function skewOffset(cal: SkewCalibration): Point2 {
  return { x: cal.expected.x - cal.measured.x, y: cal.expected.y - cal.measured.y };
}

/** Apply a translation, and if two marks exist a similarity correction, to a job point. */
export function applySkew(point: Point2, cal: SkewCalibration | null): Point2 {
  if (!cal) return point;
  if (!cal.measuredB || !cal.expectedB) {
    const offset = skewOffset(cal);
    return { x: point.x + offset.x, y: point.y + offset.y };
  }
  const measuredAngle = Math.atan2(cal.measuredB.y - cal.measured.y, cal.measuredB.x - cal.measured.x);
  const expectedAngle = Math.atan2(cal.expectedB.y - cal.expected.y, cal.expectedB.x - cal.expected.x);
  const measuredLen = Math.hypot(cal.measuredB.x - cal.measured.x, cal.measuredB.y - cal.measured.y) || 1;
  const expectedLen = Math.hypot(cal.expectedB.x - cal.expected.x, cal.expectedB.y - cal.expected.y);
  const scale = expectedLen / measuredLen;
  const rot = expectedAngle - measuredAngle;
  const dx = point.x - cal.measured.x;
  const dy = point.y - cal.measured.y;
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  return {
    x: cal.expected.x + scale * (dx * cos - dy * sin),
    y: cal.expected.y + scale * (dx * sin + dy * cos),
  };
}

export function rewriteMotionWithSkew(gcode: string, cal: SkewCalibration | null): string {
  if (!cal) return gcode;
  return gcode
    .split(/\r?\n/)
    .map((line) => {
      if (!/^(G0|G00|G1|G01)\b/i.test(line.trim())) return line;
      const x = line.match(/\bX\s*(-?\d*\.?\d+)/i);
      const y = line.match(/\bY\s*(-?\d*\.?\d+)/i);
      if (!x || !y) return line;
      const next = applySkew({ x: Number(x[1]), y: Number(y[1]) }, cal);
      return line.replace(/\bX\s*-?\d*\.?\d+/i, `X${next.x.toFixed(2)}`).replace(/\bY\s*-?\d*\.?\d+/i, `Y${next.y.toFixed(2)}`);
    })
    .join("\n");
}
