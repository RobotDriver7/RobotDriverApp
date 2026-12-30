export interface TouchOffLimits {
  expectedSurfaceZ: number;
  /** Do not travel more than this far below the expected surface. */
  maxBelowMm: number;
  stepMm: number;
  feed: number;
  /** Stop when |actual Z − commanded Z| exceeds this. */
  deviationMm: number;
  backoffMm: number;
}

export const DEFAULT_TOUCH_LIMITS: TouchOffLimits = {
  expectedSurfaceZ: 0,
  maxBelowMm: 4,
  stepMm: 0.1,
  feed: 80,
  deviationMm: 0.18,
  backoffMm: 1.2,
};

export interface TouchSample {
  commandedZ: number;
  actualZ: number;
  stall: boolean;
}

export type TouchDecision =
  | { kind: "continue"; nextZ: number }
  | { kind: "contact"; surfaceZ: number; reason: string }
  | { kind: "abort"; reason: string };

export function judgeTouchSample(sample: TouchSample, limits: TouchOffLimits, startZ: number): TouchDecision {
  if (!Number.isFinite(sample.actualZ) || !Number.isFinite(sample.commandedZ)) {
    return { kind: "abort", reason: "Position read was not a number." };
  }
  if (sample.actualZ > startZ + 1.5) {
    return { kind: "abort", reason: "Z jumped up during touch-off." };
  }
  const floor = limits.expectedSurfaceZ - limits.maxBelowMm;
  if (sample.commandedZ < floor - 1e-6) {
    return { kind: "abort", reason: `Reached the travel limit ${limits.maxBelowMm.toFixed(1)} mm below the expected surface.` };
  }
  const deviation = Math.abs(sample.actualZ - sample.commandedZ);
  if (sample.stall) {
    return { kind: "contact", surfaceZ: sample.actualZ, reason: "StallGuard reported contact." };
  }
  if (deviation > limits.deviationMm) {
    return { kind: "contact", surfaceZ: sample.actualZ, reason: `Encoder Z differs from the command by ${deviation.toFixed(2)} mm.` };
  }
  const nextZ = sample.commandedZ - limits.stepMm;
  if (nextZ < floor) {
    return { kind: "abort", reason: "No contact before the travel limit. Check the probe and the expected surface." };
  }
  return { kind: "continue", nextZ };
}

export function paperStepZ(currentZ: number, stepMm = 0.1): number {
  return currentZ - Math.abs(stepMm);
}
