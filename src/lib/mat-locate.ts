import { applyHomography, fitHomography, type Homography } from "./calibration";
import type { Point2 } from "./contour";
import {
  fitMatPose,
  inchToMatMm,
  matMmToArm,
  RULER_CORNERS,
  type MatFit,
  type MatPose,
  type MatTeachPoint,
} from "./mat-pose";


export const MOVE_MM = 1;
export const MOVE_DEG = 0.5;

export interface CameraModel {
  captureX: number;
  captureY: number;
  captureZ: number;
  /** Pixel to arm millimetres at the capture pose. */
  homography: Homography;
}

export interface PoseChange {
  shiftMm: number;
  angleDeg: number;
}

export interface BurnGate {
  registeredThisSession: boolean;
  frameTraced: boolean;
  staleConfirmed: boolean;
}

function cornerPoint(inchX: number, inchY: number, points: readonly MatTeachPoint[]): MatTeachPoint | null {
  return points.find((point) => !point.skipped && point.inchX === inchX && point.inchY === inchY) ?? null;
}

/** Translation and rotation from two ruler corners. Scale stays 1 because the mat size is known. */
export function fitTwoCornerPose(points: readonly MatTeachPoint[]): MatFit | null {
  const first = cornerPoint(0, 0, points) ?? points.find((point) => !point.skipped) ?? null;
  const second = points.find((point) => !point.skipped && point !== first) ?? null;
  if (!first || !second) return null;
  const matA = inchToMatMm(first.inchX, first.inchY);
  const matB = inchToMatMm(second.inchX, second.inchY);
  const matLen = Math.hypot(matB.x - matA.x, matB.y - matA.y);
  const armLen = Math.hypot(second.arm.x - first.arm.x, second.arm.y - first.arm.y);
  if (matLen < 10 || armLen < 10) return null;
  const angle = Math.atan2(second.arm.y - first.arm.y, second.arm.x - first.arm.x) - Math.atan2(matB.y - matA.y, matB.x - matA.x);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const pose: MatPose = {
    origin: {
      x: first.arm.x - (cos * matA.x - sin * matA.y),
      y: first.arm.y - (sin * matA.x + cos * matA.y),
    },
    angleDeg: (angle * 180) / Math.PI,
    scale: 1,
    points: [...points],
  };
  const residuals = points.map((point) => {
    if (point.skipped) return { inchX: point.inchX, inchY: point.inchY, errorMm: 0, flagged: false, skipped: true };
    const predicted = matMmToArm(pose, inchToMatMm(point.inchX, point.inchY));
    const errorMm = Math.hypot(predicted.x - point.arm.x, predicted.y - point.arm.y);
    return { inchX: point.inchX, inchY: point.inchY, errorMm, flagged: errorMm > 2.5, skipped: false };
  });
  const measured = residuals.filter((item) => !item.skipped);
  const rmsMm = Math.sqrt(measured.reduce((sum, item) => sum + item.errorMm * item.errorMm, 0) / measured.length);
  const spanError = Math.abs(armLen - matLen);
  const ok = spanError <= 2.5 && residuals.every((item) => !item.flagged);
  const parts = [
    `Quick re-locate from (${first.inchX},${first.inchY}) and (${second.inchX},${second.inchY}).`,
    `Corner span ${armLen.toFixed(1)} mm, expected ${matLen.toFixed(1)} mm.`,
    `RMS residual ${rmsMm.toFixed(2)} mm.`,
  ];
  if (spanError > 2.5) parts.push("The two corners are not the expected distance apart. Check the pointer and the position estimate.");
  return {
    pose,
    residuals,
    rmsMm,
    scale: 1,
    widthMm: 8 * 25.4,
    heightMm: 6 * 25.4,
    ok,
    message: parts.join(" "),
  };
}

export function thirdCornerResidual(fit: MatFit, point: MatTeachPoint): number {
  const predicted = matMmToArm(fit.pose, inchToMatMm(point.inchX, point.inchY));
  return Math.hypot(predicted.x - point.arm.x, predicted.y - point.arm.y);
}

export function poseChange(previous: MatPose, next: MatPose): PoseChange {
  const shiftMm = Math.hypot(next.origin.x - previous.origin.x, next.origin.y - previous.origin.y);
  let angleDeg = Math.abs(next.angleDeg - previous.angleDeg) % 360;
  if (angleDeg > 180) angleDeg = 360 - angleDeg;
  return { shiftMm, angleDeg };
}

export function matMoved(change: PoseChange, moveMm = MOVE_MM, moveDeg = MOVE_DEG): boolean {
  return change.shiftMm > moveMm || change.angleDeg > moveDeg;
}

export function cameraModelFromCorners(
  cornersPx: readonly Point2[],
  pose: MatPose,
  capture: { x: number; y: number; z: number },
): CameraModel | null {
  if (cornersPx.length < 4) return null;
  const pairs = RULER_CORNERS.map((corner, index) => ({
    pixel: cornersPx[index]!,
    arm: matMmToArm(pose, inchToMatMm(corner.inchX, corner.inchY)),
  }));
  const homography = fitHomography(pairs);
  if (!homography) return null;
  return { captureX: capture.x, captureY: capture.y, captureZ: capture.z, homography };
}

/** Map detected ruler corners into arm coordinates at the current camera pose. */
export function cornersAtPose(
  cornersPx: readonly Point2[],
  model: CameraModel,
  pose: { x: number; y: number },
): MatTeachPoint[] | null {
  if (cornersPx.length < 4) return null;
  const dx = pose.x - model.captureX;
  const dy = pose.y - model.captureY;
  const points: MatTeachPoint[] = [];
  for (let index = 0; index < RULER_CORNERS.length; index++) {
    const arm = applyHomography(model.homography, cornersPx[index]!);
    if (!arm) return null;
    const corner = RULER_CORNERS[index]!;
    points.push({
      inchX: corner.inchX,
      inchY: corner.inchY,
      arm: { x: arm.x + dx, y: arm.y + dy },
    });
  }
  return points;
}

export function relocateFromCorners(
  cornersPx: readonly Point2[],
  model: CameraModel,
  pose: { x: number; y: number },
): MatFit | null {
  const points = cornersAtPose(cornersPx, model, pose);
  if (!points) return null;
  return fitMatPose(points);
}

export function burnRegistrationAllowed(gate: BurnGate): boolean {
  if (gate.registeredThisSession) return true;
  return gate.frameTraced && gate.staleConfirmed;
}
