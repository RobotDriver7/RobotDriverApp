import type { Point2 } from "./contour";
import { reachable } from "./envelope";
import { MAT_HEIGHT_MM, MAT_INCH_MM, MAT_WIDTH_MM } from "./mat-synth";

export interface MatTeachPoint {
  inchX: number;
  inchY: number;
  arm: Point2;
  /** Arm Z recorded with M1008 A3 at this corner. */
  z?: number;
  skipped?: boolean;
}

export interface MatPose {
  /** Arm XY of mat millimetre origin (0, 0), the outer ruler corner. */
  origin: Point2;
  /** Rotation of mat +X in arm coordinates, degrees. */
  angleDeg: number;
  scale: number;
  points: MatTeachPoint[];
}

export interface CornerResidual {
  inchX: number;
  inchY: number;
  errorMm: number;
  flagged: boolean;
  skipped: boolean;
}

export interface MatFit {
  pose: MatPose;
  residuals: CornerResidual[];
  rmsMm: number;
  scale: number;
  widthMm: number;
  heightMm: number;
  ok: boolean;
  message: string;
}

/** Outer corners of the white tick-ruler frame, in teaching order. */
export const RULER_CORNERS: { inchX: number; inchY: number; label: string }[] = [
  { inchX: 0, inchY: 0, label: "0,0" },
  { inchX: 8, inchY: 0, label: "8,0" },
  { inchX: 8, inchY: 6, label: "8,6" },
  { inchX: 0, inchY: 6, label: "0,6" },
];

export const RESIDUAL_FLAG_MM = 2.5;
export const SCALE_TOLERANCE = 0.04;

export function inchToMatMm(inchX: number, inchY: number): Point2 {
  return { x: inchX * MAT_INCH_MM, y: inchY * MAT_INCH_MM };
}

function taught(points: readonly MatTeachPoint[]): MatTeachPoint[] {
  return points.filter((point) => !point.skipped);
}

/**
 * Least-squares similarity: mat millimetres to arm millimetres.
 * Needs at least three ruler corners. Scale is checked against 203.2 × 152.4 mm.
 */
export function fitMatPose(points: readonly MatTeachPoint[]): MatFit | null {
  const used = taught(points);
  if (used.length < 3) return null;
  const mat = used.map((point) => inchToMatMm(point.inchX, point.inchY));
  const arm = used.map((point) => point.arm);
  const matCx = mat.reduce((sum, point) => sum + point.x, 0) / mat.length;
  const matCy = mat.reduce((sum, point) => sum + point.y, 0) / mat.length;
  const armCx = arm.reduce((sum, point) => sum + point.x, 0) / arm.length;
  const armCy = arm.reduce((sum, point) => sum + point.y, 0) / arm.length;
  let dot = 0;
  let cross = 0;
  let matNorm = 0;
  for (let i = 0; i < used.length; i++) {
    const px = mat[i]!.x - matCx;
    const py = mat[i]!.y - matCy;
    const qx = arm[i]!.x - armCx;
    const qy = arm[i]!.y - armCy;
    dot += px * qx + py * qy;
    cross += px * qy - py * qx;
    matNorm += px * px + py * py;
  }
  if (matNorm < 100) return null;
  const scale = Math.hypot(dot, cross) / matNorm;
  if (!(scale > 0.5) || scale > 1.5) return null;
  const angle = Math.atan2(cross, dot);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const origin = {
    x: armCx - scale * (cos * matCx - sin * matCy),
    y: armCy - scale * (sin * matCx + cos * matCy),
  };
  const pose: MatPose = {
    origin,
    angleDeg: (angle * 180) / Math.PI,
    scale,
    points: [...points],
  };
  const residuals: CornerResidual[] = points.map((point) => {
    if (point.skipped) {
      return { inchX: point.inchX, inchY: point.inchY, errorMm: 0, flagged: false, skipped: true };
    }
    const predicted = matMmToArm(pose, inchToMatMm(point.inchX, point.inchY));
    const errorMm = Math.hypot(predicted.x - point.arm.x, predicted.y - point.arm.y);
    return {
      inchX: point.inchX,
      inchY: point.inchY,
      errorMm,
      flagged: errorMm > RESIDUAL_FLAG_MM,
      skipped: false,
    };
  });
  const measured = residuals.filter((item) => !item.skipped);
  const rmsMm = Math.sqrt(measured.reduce((sum, item) => sum + item.errorMm * item.errorMm, 0) / measured.length);
  const widthMm = spanMm(pose, 0, 0, 8, 0);
  const heightMm = spanMm(pose, 0, 0, 0, 6);
  const scaleBad = Math.abs(scale - 1) > SCALE_TOLERANCE;
  const flagged = residuals.filter((item) => item.flagged);
  const ok = !scaleBad && flagged.length === 0;
  const parts = [
    `Scale ${scale.toFixed(3)} (mat ${widthMm.toFixed(1)} × ${heightMm.toFixed(1)} mm, expected ${MAT_WIDTH_MM.toFixed(1)} × ${MAT_HEIGHT_MM.toFixed(1)} mm).`,
    `RMS residual ${rmsMm.toFixed(2)} mm.`,
  ];
  if (scaleBad) parts.push("Scale is off by more than 4%. Redo the corner touches.");
  if (flagged.length) {
    parts.push(
      `Redo ${flagged.map((item) => `(${item.inchX},${item.inchY}) ${item.errorMm.toFixed(1)} mm`).join(", ")}.`,
    );
  }
  if (used.length === 3) parts.push("Fitted from the three reachable corners.");
  return { pose, residuals, rmsMm, scale, widthMm, heightMm, ok, message: parts.join(" ") };
}

function spanMm(pose: MatPose, x0: number, y0: number, x1: number, y1: number): number {
  const a = matMmToArm(pose, inchToMatMm(x0, y0));
  const b = matMmToArm(pose, inchToMatMm(x1, y1));
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function matMmToArm(pose: MatPose, mat: Point2): Point2 {
  const rad = (pose.angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: pose.origin.x + pose.scale * (cos * mat.x - sin * mat.y),
    y: pose.origin.y + pose.scale * (sin * mat.x + cos * mat.y),
  };
}

export function armToMatMm(pose: MatPose, arm: Point2): Point2 {
  const rad = (-pose.angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = (arm.x - pose.origin.x) / pose.scale;
  const dy = (arm.y - pose.origin.y) / pose.scale;
  return { x: cos * dx - sin * dy, y: sin * dx + cos * dy };
}

export function matCornersMm(): Point2[] {
  return RULER_CORNERS.map((corner) => inchToMatMm(corner.inchX, corner.inchY));
}

/** Similarity from the first two taught corners, used to predict the rest. */
export function predictPose(points: readonly MatTeachPoint[]): MatPose | null {
  const used = taught(points);
  if (used.length < 2) return null;
  const a = used[0]!;
  const b = used[1]!;
  const matA = inchToMatMm(a.inchX, a.inchY);
  const matB = inchToMatMm(b.inchX, b.inchY);
  const matLen = Math.hypot(matB.x - matA.x, matB.y - matA.y);
  const armLen = Math.hypot(b.arm.x - a.arm.x, b.arm.y - a.arm.y);
  if (matLen < 10 || armLen < 10) return null;
  const scale = armLen / matLen;
  const angle = Math.atan2(b.arm.y - a.arm.y, b.arm.x - a.arm.x) - Math.atan2(matB.y - matA.y, matB.x - matA.x);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return {
    origin: {
      x: a.arm.x - scale * (cos * matA.x - sin * matA.y),
      y: a.arm.y - scale * (sin * matA.x + cos * matA.y),
    },
    angleDeg: (angle * 180) / Math.PI,
    scale,
    points: [...points],
  };
}

export function cornerReachable(arm: Point2, z: number): boolean {
  return reachable(arm.x, arm.y, z);
}

/** Empty string when the whole mat is reachable at this Z. */
export function matReachWarning(pose: MatPose, z = 0): string {
  const samples: Point2[] = [];
  for (let x = 0; x <= MAT_WIDTH_MM; x += MAT_WIDTH_MM / 4) {
    samples.push({ x, y: 0 }, { x, y: MAT_HEIGHT_MM });
  }
  for (let y = 0; y <= MAT_HEIGHT_MM; y += MAT_HEIGHT_MM / 3) {
    samples.push({ x: 0, y }, { x: MAT_WIDTH_MM, y });
  }
  const missed: string[] = [];
  for (const corner of RULER_CORNERS) {
    const arm = matMmToArm(pose, inchToMatMm(corner.inchX, corner.inchY));
    if (!reachable(arm.x, arm.y, z)) missed.push(`(${corner.label})`);
  }
  for (const sample of samples) {
    const arm = matMmToArm(pose, sample);
    if (!reachable(arm.x, arm.y, z)) {
      const cornerNote = missed.length ? ` Corners outside the sector: ${missed.join(", ")}.` : "";
      return `Part of the mat is outside the reachable sector, near arm X${arm.x.toFixed(0)} Y${arm.y.toFixed(0)}.${cornerNote} Move the mat, or register with the three reachable corners and keep the workpiece on the reachable part.`;
    }
  }
  return "";
}

/** Mock and sample pose: mat origin in front of the arm, axes aligned with the arm. */
export function defaultSampleMatPose(): MatFit {
  const origin = { x: -80, y: 160 };
  const points: MatTeachPoint[] = RULER_CORNERS.map((corner) => ({
    inchX: corner.inchX,
    inchY: corner.inchY,
    arm: { x: origin.x + corner.inchX * MAT_INCH_MM, y: origin.y + corner.inchY * MAT_INCH_MM },
  }));
  return fitMatPose(points)!;
}
