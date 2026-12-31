import { applyHomography, fitHomography, invertHomography, type Homography } from "./calibration";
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
/** A larger Z change breaks the saved pixel-to-arm mapping. */
export const CAPTURE_Z_TOLERANCE_MM = 2;
export const SKEW_TOLERANCE_DEG = 8;

export interface CapturePose {
  x: number;
  y: number;
  z: number;
  /** Extra camera rotation beyond base yaw, degrees. */
  wristDeg?: number;
}

export interface CameraModel {
  captureX: number;
  captureY: number;
  captureZ: number;
  captureYawDeg: number;
  captureWristDeg: number;
  /** Pixel to arm millimetres at the capture pose. */
  homography: Homography;
}

export interface JobRegistration {
  sessionToken: string;
  jobToken: string;
  registeredSession: string;
  registeredJob: string;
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

/** Base yaw in degrees. Home at X0 Y180 is 0, matching the arm model. */
export function baseYawDeg(x: number, y: number): number {
  return (Math.atan2(x, y) * 180) / Math.PI;
}

export function cameraOrientationDeg(pose: { x: number; y: number; wristDeg?: number }): number {
  return baseYawDeg(pose.x, pose.y) + (pose.wristDeg ?? 0);
}

export function captureZUsable(captureZ: number, poseZ: number, toleranceMm = CAPTURE_Z_TOLERANCE_MM): boolean {
  return Math.abs(poseZ - captureZ) <= toleranceMm;
}

export function normalizeCameraModel(model: CameraModel | null): CameraModel | null {
  if (!model || !Array.isArray(model.homography?.h)) return null;
  return {
    ...model,
    captureYawDeg: Number.isFinite(model.captureYawDeg) ? model.captureYawDeg : baseYawDeg(model.captureX, model.captureY),
    captureWristDeg: Number.isFinite(model.captureWristDeg) ? model.captureWristDeg : 0,
  };
}

export function cameraModelFromCorners(
  cornersPx: readonly Point2[],
  pose: MatPose,
  capture: CapturePose,
): CameraModel | null {
  if (cornersPx.length < 4) return null;
  const pairs = RULER_CORNERS.map((corner, index) => ({
    pixel: cornersPx[index]!,
    arm: matMmToArm(pose, inchToMatMm(corner.inchX, corner.inchY)),
  }));
  const homography = fitHomography(pairs);
  if (!homography) return null;
  return {
    captureX: capture.x,
    captureY: capture.y,
    captureZ: capture.z,
    captureYawDeg: baseYawDeg(capture.x, capture.y),
    captureWristDeg: capture.wristDeg ?? 0,
    homography,
  };
}

/** Camera pixel to arm millimetres, including yaw and wrist change since the capture pose. */
export function cameraPixelToArm(pixel: Point2, model: CameraModel, pose: CapturePose): Point2 | null {
  if (!captureZUsable(model.captureZ, pose.z)) return null;
  const mapped = applyHomography(model.homography, pixel);
  if (!mapped) return null;
  const delta = cameraOrientationDeg(pose) - (model.captureYawDeg + model.captureWristDeg);
  const offset = rotateOffset(mapped.x - model.captureX, mapped.y - model.captureY, delta);
  return { x: pose.x + offset.x, y: pose.y + offset.y };
}

/** Arm millimetres back to a camera pixel at the current pose. */
export function armToCameraPixel(arm: Point2, model: CameraModel, pose: CapturePose): Point2 | null {
  if (!captureZUsable(model.captureZ, pose.z)) return null;
  const delta = cameraOrientationDeg(pose) - (model.captureYawDeg + model.captureWristDeg);
  const offset = rotateOffset(arm.x - pose.x, arm.y - pose.y, -delta);
  const inverse = invertHomography(model.homography);
  if (!inverse) return null;
  return applyHomography(inverse, { x: model.captureX + offset.x, y: model.captureY + offset.y });
}

function rotateOffset(dx: number, dy: number, deltaDeg: number): Point2 {
  const rad = (deltaDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return { x: cos * dx - sin * dy, y: sin * dx + cos * dy };
}

/** Map detected ruler corners into arm coordinates at the pose where the picture was taken. */
export function cornersAtPose(
  cornersPx: readonly Point2[],
  model: CameraModel,
  pose: CapturePose,
): MatTeachPoint[] | null {
  if (cornersPx.length < 4) return null;
  if (!captureZUsable(model.captureZ, pose.z)) return null;
  const delta = cameraOrientationDeg(pose) - (model.captureYawDeg + model.captureWristDeg);
  const points: MatTeachPoint[] = [];
  for (let index = 0; index < RULER_CORNERS.length; index++) {
    const mapped = applyHomography(model.homography, cornersPx[index]!);
    if (!mapped) return null;
    const offset = rotateOffset(mapped.x - model.captureX, mapped.y - model.captureY, delta);
    const corner = RULER_CORNERS[index]!;
    points.push({
      inchX: corner.inchX,
      inchY: corner.inchY,
      arm: { x: pose.x + offset.x, y: pose.y + offset.y },
    });
  }
  return points;
}

function sideMm(a: Point2, b: Point2): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function cornerAngleDeg(prev: Point2, corner: Point2, next: Point2): number {
  const ax = prev.x - corner.x;
  const ay = prev.y - corner.y;
  const bx = next.x - corner.x;
  const by = next.y - corner.y;
  const denom = Math.hypot(ax, ay) * Math.hypot(bx, by);
  if (denom < 1e-6) return 0;
  const cos = Math.min(1, Math.max(-1, (ax * bx + ay * by) / denom));
  return (Math.acos(cos) * 180) / Math.PI;
}

/** Reject a camera mat whose size, skew, or corner residual is not the printed frame. */
export function matLocatePlausible(fit: MatFit, points: readonly MatTeachPoint[]): boolean {
  if (!fit.ok || points.length < 4) return false;
  const arms = points.map((point) => point.arm);
  const width = sideMm(arms[0]!, arms[1]!);
  const height = sideMm(arms[0]!, arms[3]!);
  const width2 = sideMm(arms[3]!, arms[2]!);
  const height2 = sideMm(arms[1]!, arms[2]!);
  const expectedW = 8 * 25.4;
  const expectedH = 6 * 25.4;
  if (Math.abs(width - expectedW) > expectedW * 0.04 || Math.abs(width2 - expectedW) > expectedW * 0.04) return false;
  if (Math.abs(height - expectedH) > expectedH * 0.04 || Math.abs(height2 - expectedH) > expectedH * 0.04) return false;
  const angles = [
    cornerAngleDeg(arms[3]!, arms[0]!, arms[1]!),
    cornerAngleDeg(arms[0]!, arms[1]!, arms[2]!),
    cornerAngleDeg(arms[1]!, arms[2]!, arms[3]!),
    cornerAngleDeg(arms[2]!, arms[3]!, arms[0]!),
  ];
  if (angles.some((angle) => Math.abs(angle - 90) > SKEW_TOLERANCE_DEG)) return false;
  return fit.rmsMm <= 2.5;
}

export function relocateFromCorners(
  cornersPx: readonly Point2[],
  model: CameraModel,
  pose: CapturePose,
): MatFit | null {
  const points = cornersAtPose(cornersPx, model, pose);
  if (!points) return null;
  const fit = fitMatPose(points);
  if (!fit || !matLocatePlausible(fit, points)) return null;
  return fit;
}

/** One fresh registration belongs to one job in the current session. */
export function jobRegistrationCurrent(state: JobRegistration): boolean {
  return !!state.sessionToken
    && !!state.jobToken
    && state.registeredSession === state.sessionToken
    && state.registeredJob === state.jobToken;
}

/** Read a wrist or tool angle when a joint reply includes one. A pose reply is ignored. */
export function parseWristDeg(text: string): number | null {
  if (/\bX\s*[:=]/i.test(text) && /\bY\s*[:=]/i.test(text)) return null;
  const match = text.match(/\b(?:W|WRIST|T|TOOL)\s*[:=]\s*(-?\d+(?:\.\d+)?)/i);
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isFinite(value) ? value : null;
}

export function burnRegistrationAllowed(gate: BurnGate): boolean {
  if (gate.registeredThisSession) return true;
  return gate.frameTraced && gate.staleConfirmed;
}
