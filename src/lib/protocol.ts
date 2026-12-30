/** Confirmed and assumed HUENIT serial settings. See README for sources. */
export const HUENIT_BAUD_DEFAULT = 115200;
export const HUENIT_BAUD_CHOICES = [9600, 19200, 38400, 57600, 115200, 230400, 250000] as const;

/** FTDI FT-X IDs reported by community port detectors. */
export const HUENIT_USB_VENDOR_ID = 0x0403;
export const HUENIT_USB_PRODUCT_ID = 0x6015;

export const HOME_POSE = { x: 0, y: 180, z: 0 } as const;
/** Safe home: same XY as the old home, with Z raised so the tool clears the mat. */
export const HOME_SAFE_POSE = { x: 0, y: 180, z: 30 } as const;
export const DEFAULT_FEED = 2400;
/** About 20 mm/s after the firmware's M220 S800 override. Commanded F = mm/s × 60 / 8. */
export const HOME_FEED = 150;

export const CMD_ABSOLUTE = "G90";
export const CMD_RELATIVE = "G91";
export const CMD_MILLIMETERS = "G21";
export const CMD_WAIT_MOTION = "M400";
export const CMD_QUERY_OFFSETS = "M1008 A1";
/** XYZ position read. Does not move the arm. */
export const CMD_QUERY_POSE = "M1008 A3";
export const CMD_QUERY_POSE_ALT = "M1008 A3";
/** Joint angles in degrees. Does not move the arm. */
export const CMD_QUERY_JOINTS = "M1008 A2";
/** Official HUENIT home. This moves the arm. Never use it as a pose query. */
export const CMD_OFFICIAL_HOME = "M1008 A5";
export const CMD_QUERY_MODULE = "M114";
/** Firmware asks for this before Bluetooth G-code is accepted. */
export const CMD_ENABLE_BLUETOOTH = "M1711";
export const CMD_MOTORS_OFF = "M84";
export const CMD_MOTORS_ON = "M17";
/** Official HUENIT quick-stop. LAB and the Android app send M4100, not Marlin M410. */
export const CMD_QUICKSTOP = "M4100";
/** Marlin full halt. Not confirmed on HUENIT firmware; may need a power cycle. */
export const CMD_HALT = "M112";

export interface Pose {
  x: number;
  y: number;
  z: number;
}

const OK_LINE = /(?:^|\s)ok(?:\s|$)/i;
const ERROR_LINE = /^(?:error\b|!!)|unknown command|unknown g-?code/i;
const BUSY_LINE = /\bbusy\b/i;
const RESEND_LINE = /^resend:/i;

export function isAckLine(line: string): boolean {
  return OK_LINE.test(line.trim());
}

export function isErrorLine(line: string): boolean {
  const text = line.trim();
  return ERROR_LINE.test(text) || RESEND_LINE.test(text);
}

export function isBusyLine(line: string): boolean {
  return BUSY_LINE.test(line);
}

export function parsePose(text: string): Pose | null {
  const match = text.match(
    /\bX\s*[:=]\s*(-?\d+(?:\.\d+)?)\s*Y\s*[:=]\s*(-?\d+(?:\.\d+)?)\s*Z\s*[:=]\s*(-?\d+(?:\.\d+)?)/i,
  );
  if (!match) return null;
  const x = Number(match[1]);
  const y = Number(match[2]);
  const z = Number(match[3]);
  if (![x, y, z].every(Number.isFinite)) return null;
  return { x, y, z };
}

/**
 * Safe home. Raises Z first, then moves XY with G1.
 * Never G28, never M1008 A5, and never a G0 arc.
 */
export function homeCommands(from: Pose = HOME_SAFE_POSE, repliesExpected = true, feed = HOME_FEED): string[] {
  const clearZ = Math.max(from.z, HOME_SAFE_POSE.z);
  const lines = [CMD_ABSOLUTE, CMD_MILLIMETERS];
  if (from.z < HOME_SAFE_POSE.z - 0.05) lines.push(`G1 Z${HOME_SAFE_POSE.z} F${feed}`);
  lines.push(`G1 X${HOME_SAFE_POSE.x} Y${HOME_SAFE_POSE.y} Z${clearZ} F${feed}`);
  if (repliesExpected) lines.push(CMD_WAIT_MOTION);
  return lines;
}


export function formatPose(pose: Pose): string {
  return `X ${pose.x.toFixed(2)}   Y ${pose.y.toFixed(2)}   Z ${pose.z.toFixed(2)}`;
}

export function isOfficialHomeCommand(command: string): boolean {
  return /^M1008\s+A5\b/i.test(command.trim());
}

const FEED_RE = /\bF\s*(-?\d*\.?\d+)/i;
const AXIS_RE = { x: /\bX\s*(-?\d*\.?\d+)/i, y: /\bY\s*(-?\d*\.?\d+)/i, z: /\bZ\s*(-?\d*\.?\d+)/i };

/** Blind Bluetooth pacing when the arm sends no replies. Feed is mm/min. */
export function noAckPaceMs(command: string, pose: Pose | null, lastFeed = DEFAULT_FEED, absolute = true): number {
  const text = command.trim();
  const feedMatch = text.match(FEED_RE);
  const feed = feedMatch ? Number(feedMatch[1]) : lastFeed;
  const safeFeed = Number.isFinite(feed) && feed > 0 ? feed : DEFAULT_FEED;
  if (!/^(G0|G00|G1|G01|G2|G02|G3|G03)\b/i.test(text)) {
    if (/^M400\b/i.test(text)) return 400;
    return 120;
  }
  const from = pose ?? HOME_POSE;
  const target = {
    x: axisOr(text, "x", absolute ? from.x : 0),
    y: axisOr(text, "y", absolute ? from.y : 0),
    z: axisOr(text, "z", absolute ? from.z : 0),
  };
  const distance = absolute
    ? Math.hypot(target.x - from.x, target.y - from.y, target.z - from.z)
    : Math.hypot(target.x, target.y, target.z);
  const travelMm = pose ? distance : Math.max(distance, 40);
  // Firmware boot sets M220 S800, so commanded F is not mm/min. Actual mm/min is F × 8.
  const mmPerMin = safeFeed * 8;
  const moveMs = (travelMm / mmPerMin) * 60_000;
  return Math.max(180, Math.ceil(moveMs + 250));
}

export function applyMotionPose(command: string, pose: Pose, absolute: boolean): Pose {
  const text = command.trim();
  if (!/^(G0|G00|G1|G01)\b/i.test(text)) return pose;
  const next = { ...pose };
  for (const axis of ["x", "y", "z"] as const) {
    const match = text.match(AXIS_RE[axis]);
    if (!match) continue;
    const value = Number(match[1]);
    if (!Number.isFinite(value)) continue;
    next[axis] = absolute ? value : pose[axis] + value;
  }
  return next;
}

function axisOr(command: string, axis: "x" | "y" | "z", fallback: number): number {
  const match = command.match(AXIS_RE[axis]);
  if (!match) return fallback;
  const value = Number(match[1]);
  return Number.isFinite(value) ? value : fallback;
}

export function timeoutForCommand(command: string): number {
  const text = command.trim();
  if (/^(G0|G00|G1|G01|G2|G02|G3|G03|G28|G4|G04|M400|M109|M190)\b/i.test(text)) {
    return 120_000;
  }
  if (/^M118\b/i.test(text)) return 8_000;
  return 15_000;
}
