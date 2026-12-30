import type { Point2 } from "./contour";
import { reachable } from "./envelope";
import { armToMatMm, type MatPose } from "./mat-pose";
import { MAT_HEIGHT_MM, MAT_WIDTH_MM } from "./mat-synth";

/** HUENIT M1601 S is power percent × 10, so S1 is 0.1% and the smallest step. */
export const POINTER_S_STEP = 1;
/** Hard ceiling for the PVC reference-mat ramp. S5 is 0.5%. */
export const POINTER_CEILING_S = 5;
export const POINTER_S_MAX = 5;
export const POINTER_PULSE_MS = 35;
export const POINTER_LEVELS = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40] as const;

export interface PointerCalibration {
  /** Lowest M1601 S that produced a visible dot. Below this the diode does not lase usefully. */
  thresholdS: number;
  /** Highest visible S that left no mark. */
  pointerS: number;
  presetId: string;
}

export function sToPercent(s: number): number {
  return s / 10;
}

export function pointerCommand(s: number): string {
  const level = Math.max(1, Math.min(POINTER_S_MAX, Math.round(s)));
  return `M1601 S${level}`;
}

/**
 * Default pointer power is the lowest visible level.
 * Dark materials can mark just above the threshold, so the saved pointer stays at that level
 * until the user picks a higher unmarked dot.
 */
export function defaultPointerS(thresholdS: number, highestUnmarkedS?: number): number {
  const threshold = Math.max(1, Math.round(thresholdS));
  if (highestUnmarkedS == null) return threshold;
  return Math.max(threshold, Math.min(Math.round(highestUnmarkedS), POINTER_S_MAX));
}

export function calibrationFromPicks(thresholdS: number, highestUnmarkedS: number, presetId: string): PointerCalibration | null {
  if (!(thresholdS >= 1) || !(highestUnmarkedS >= thresholdS)) return null;
  return {
    thresholdS: Math.round(thresholdS),
    pointerS: defaultPointerS(thresholdS, highestUnmarkedS),
    presetId,
  };
}

export interface PointerGate {
  pose: Point2 & { z: number };
  mat: MatPose | null;
  /** Calibration on a scrap may proceed on a reachable pose after the user confirms a surface is under the beam. */
  scrapConfirmed: boolean;
}

/** Empty string when the pointer may fire. */
export function pointerBlockReason(gate: PointerGate): string {
  if (!reachable(gate.pose.x, gate.pose.y, gate.pose.z)) {
    return "Pointer blocked: this pose is outside the reachable sector, so there may be no surface under the beam.";
  }
  if (gate.mat) {
    const mat = armToMatMm(gate.mat, gate.pose);
    const margin = 2;
    if (mat.x < -margin || mat.y < -margin || mat.x > MAT_WIDTH_MM + margin || mat.y > MAT_HEIGHT_MM + margin) {
      return "Pointer blocked: the beam would land off the mat, with no confirmed surface below.";
    }
    return "";
  }
  if (!gate.scrapConfirmed) {
    return "Pointer blocked: register the mat, or confirm a scrap surface is under the beam.";
  }
  return "";
}

export function dotOffsets(count: number, pitchMm = 4): Point2[] {
  return Array.from({ length: count }, (_, index) => ({ x: index * pitchMm, y: 0 }));
}
