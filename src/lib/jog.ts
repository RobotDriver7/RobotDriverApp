import { radiusBandAt, radialDistance, reachPenalty, reachable } from "./envelope";
import { CMD_ABSOLUTE, CMD_QUICKSTOP, CMD_WAIT_MOTION, type Pose } from "./protocol";

/**
 * Firmware 2.1.0 boot script includes `M220 S800`. LAB converts mm/s to F with
 * ×7.5 for that override: commanded F = mm/s × 60 / 8.
 */
export const FEED_OVERRIDE = 8;
export const JOG_LOOKAHEAD_USB = 3;
export const JOG_LOOKAHEAD_BLE = 2;
export const JOG_HOLD_MS = 180;

export type JogFeel = "smooth" | "normal";

export interface JogVector {
  dx: number;
  dy: number;
  dz: number;
}

/** Firmware startup values from the 2.1.0 image. Burns restore these. */
export const BURN_MOTION_COMMANDS = ["M204 P400 R400 T400", "M205 X10 Y10 Z10 B5000"] as const;

/** Gentler accel and jerk for jog. M201/M203 stay at the firmware defaults. */
export const SMOOTH_JOG_MOTION_COMMANDS = ["M204 P120 R120 T120", "M205 X4 Y4 Z5 B5000"] as const;

const FEEL_SPEED_MM_S: Record<JogFeel, number> = {
  smooth: 12,
  normal: 28,
};

const FEEL_HOLD_SEGMENT_MM: Record<JogFeel, number> = {
  smooth: 4,
  normal: 6,
};

export function commandedFeed(speedMmS: number): number {
  return Math.max(1, Math.round((speedMmS * 60) / FEED_OVERRIDE));
}

export function actualSpeedMmS(commandedF: number): number {
  return (commandedF * FEED_OVERRIDE) / 60;
}

export function parseJogSpec(spec: string): JogVector {
  const text = spec.trim().toUpperCase();
  const vector = { dx: 0, dy: 0, dz: 0 };
  const matches = text.matchAll(/([XYZ])([+-])/g);
  for (const match of matches) {
    const sign = match[2] === "-" ? -1 : 1;
    if (match[1] === "X") vector.dx = sign;
    if (match[1] === "Y") vector.dy = sign;
    if (match[1] === "Z") vector.dz = sign;
  }
  return vector;
}

export function jogVectorLength(vector: JogVector): number {
  return Math.hypot(vector.dx, vector.dy, vector.dz);
}

export function isDiagonal(vector: JogVector): boolean {
  return [vector.dx, vector.dy, vector.dz].filter((value) => value !== 0).length > 1;
}

export function combineJogSpecs(specs: readonly string[]): JogVector {
  const vector = { dx: 0, dy: 0, dz: 0 };
  for (const spec of specs) {
    const part = parseJogSpec(spec);
    vector.dx += part.dx;
    vector.dy += part.dy;
    vector.dz += part.dz;
  }
  vector.dx = Math.sign(vector.dx);
  vector.dy = Math.sign(vector.dy);
  vector.dz = Math.sign(vector.dz);
  return vector;
}

export function nextJogPose(pose: Pose, vector: JogVector, distanceMm: number): Pose {
  const length = jogVectorLength(vector) || 1;
  const scale = distanceMm / length;
  return {
    x: pose.x + vector.dx * scale,
    y: pose.y + vector.dy * scale,
    z: pose.z + vector.dz * scale,
  };
}

/** Slow down near the inner or outer reach, where a diagonal spikes joint speed. */
export function reachSpeedScale(pose: Pose, vector: JogVector): number {
  const band = radiusBandAt(pose.z, (Math.atan2(pose.x, pose.y) * 180) / Math.PI);
  if (!band) return 1;
  const radius = radialDistance(pose.x, pose.y);
  const margin = Math.min(radius - band.inner, band.outer - radius);
  let scale = 1;
  if (margin < 18) scale = Math.max(0.45, margin / 18);
  if (isDiagonal(vector) && margin < 28) scale *= 0.75;
  return Math.max(0.4, Math.min(1, scale));
}

export function jogSpeedMmS(feel: JogFeel, pose: Pose, vector: JogVector): number {
  return FEEL_SPEED_MM_S[feel] * reachSpeedScale(pose, vector);
}

/** Hold starts at the base segment, then grows so a long press covers distance. */
export function jogHoldAccel(heldMs: number): number {
  const t = Math.max(0, heldMs - 280);
  return 1 + Math.min(0.75, t / 1500);
}

export function jogHoldSegmentMm(feel: JogFeel, stepMm: number, heldMs = 0): number {
  const base = Math.max(FEEL_HOLD_SEGMENT_MM[feel], Math.abs(stepMm));
  return base * jogHoldAccel(heldMs);
}

export function jogHoldSpeedMmS(feel: JogFeel, pose: Pose, vector: JogVector, heldMs = 0): number {
  return jogSpeedMmS(feel, pose, vector) * jogHoldAccel(heldMs);
}

export function jogSegmentMs(distanceMm: number, speedMmS: number): number {
  const speed = Math.max(1, speedMmS);
  return Math.max(80, Math.ceil((Math.abs(distanceMm) / speed) * 1000));
}

export function jogMotionCommands(feel: JogFeel): string[] {
  return feel === "smooth" ? [...SMOOTH_JOG_MOTION_COMMANDS] : [...BURN_MOTION_COMMANDS];
}

function axisWord(axis: "X" | "Y" | "Z", value: number): string {
  return `${axis}${Number(value.toFixed(3))}`;
}

/**
 * Absolute G1 to the pose this jog step should reach.
 * A single-axis jog names only that axis, so a Z move cannot rewrite X or Y
 * from a stale estimate. The target is computed from the tracked pose at send
 * time, so a later G90 cannot turn a relative step into a move toward the origin.
 */
export function jogMoveCommand(pose: Pose, vector: JogVector, distanceMm: number, feed: number): string {
  const length = jogVectorLength(vector);
  if (!(length > 0) || !(distanceMm > 0)) throw new Error("Jog move needs a direction and a distance.");
  const next = nextJogPose(pose, vector, distanceMm);
  const words: string[] = [];
  if (vector.dx !== 0) words.push(axisWord("X", next.x));
  if (vector.dy !== 0) words.push(axisWord("Y", next.y));
  if (vector.dz !== 0) words.push(axisWord("Z", next.z));
  return `G1 ${words.join(" ")} F${Math.max(1, Math.round(feed))}`;
}

export const POSE_UNCERTAIN_MESSAGE =
  "Position is not confirmed after Home or reconnect. Jogs stay blocked until the arm reports XYZ, or you confirm the shown position matches the arm.";

export function jogTapCommands(
  vector: JogVector,
  distanceMm: number,
  feel: JogFeel,
  pose: Pose,
  repliesExpected = true,
): string[] {
  const feed = commandedFeed(jogSpeedMmS(feel, pose, vector));
  const lines = [CMD_ABSOLUTE, jogMoveCommand(pose, vector, distanceMm, feed)];
  if (repliesExpected) lines.push(CMD_WAIT_MOTION);
  return lines;
}

export function jogSessionStartCommands(): string[] {
  return [CMD_ABSOLUTE];
}

export function jogSessionEndCommands(): string[] {
  return [CMD_ABSOLUTE];
}

/** Shown beside the jog pad whenever a move is refused. */
export function jogRefuseReason(next: Pose): string {
  return `At reach limit, move inward. X${next.x.toFixed(1)} Y${next.y.toFixed(1)} Z${next.z.toFixed(1)} is outside the reachable sector at this height.`;
}

/** Allow a move that stays reachable, or that walks an estimated pose back toward the safe zone. */
export function jogMoveAllowed(pose: Pose, vector: JogVector, distanceMm: number): boolean {
  const next = nextJogPose(pose, vector, distanceMm);
  if (reachable(next.x, next.y, next.z)) return true;
  if (reachable(pose.x, pose.y, pose.z)) return false;
  return reachPenalty(next) < reachPenalty(pose) - 0.05;
}

export function jogHoldStartCommands(): string[] {
  return [CMD_ABSOLUTE];
}

export function jogReleaseCommands(): string[] {
  return [CMD_QUICKSTOP];
}

export function jogTargetReachable(pose: Pose, vector: JogVector, distanceMm: number): boolean {
  return jogMoveAllowed(pose, vector, distanceMm);
}

export function lookaheadDepth(link: "usb" | "ble" | "mock" | null): number {
  return link === "ble" ? JOG_LOOKAHEAD_BLE : JOG_LOOKAHEAD_USB;
}

/** Single-axis helper kept for the older jog call sites. */
export function jogCommands(axis: "X" | "Y" | "Z", deltaMm: number, feel: JogFeel = "smooth", pose: Pose = { x: 0, y: 180, z: 0 }): string[] {
  const vector = parseJogSpec(`${axis}${deltaMm < 0 ? "-" : "+"}`);
  return jogTapCommands(vector, Math.abs(deltaMm), feel, pose);
}
