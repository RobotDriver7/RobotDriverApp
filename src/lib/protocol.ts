/** Confirmed and assumed HUENIT serial settings. See README for sources. */
export const HUENIT_BAUD_DEFAULT = 115200;
export const HUENIT_BAUD_CHOICES = [9600, 19200, 38400, 57600, 115200, 230400, 250000] as const;

/** FTDI FT-X IDs reported by community port detectors. */
export const HUENIT_USB_VENDOR_ID = 0x0403;
export const HUENIT_USB_PRODUCT_ID = 0x6015;

export const HOME_POSE = { x: 0, y: 180, z: 0 } as const;
export const DEFAULT_FEED = 2400;
export const HOME_FEED = 3000;

export const CMD_ABSOLUTE = "G90";
export const CMD_RELATIVE = "G91";
export const CMD_MILLIMETERS = "G21";
export const CMD_WAIT_MOTION = "M400";
export const CMD_QUERY_OFFSETS = "M1008 A1";
export const CMD_QUERY_POSE = "M1008 A5";
export const CMD_QUERY_POSE_ALT = "M1008 A3";
export const CMD_QUERY_MODULE = "M114";
/** Firmware asks for this before Bluetooth G-code is accepted. */
export const CMD_ENABLE_BLUETOOTH = "M1711";
export const CMD_MOTORS_OFF = "M84";
export const CMD_MOTORS_ON = "M17";
/** Marlin quick-stop. Not confirmed on HUENIT firmware. */
export const CMD_QUICKSTOP = "M410";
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

export function homeCommands(feed = HOME_FEED): string[] {
  return [
    CMD_ABSOLUTE,
    CMD_MILLIMETERS,
    `G0 X${HOME_POSE.x} Y${HOME_POSE.y} Z${HOME_POSE.z} F${feed}`,
    CMD_WAIT_MOTION,
  ];
}

export function jogCommands(
  axis: "X" | "Y" | "Z",
  deltaMm: number,
  feed = DEFAULT_FEED,
): string[] {
  const delta = Number(deltaMm.toFixed(3));
  return [
    CMD_RELATIVE,
    `G1 ${axis}${delta} F${feed}`,
    CMD_WAIT_MOTION,
    CMD_ABSOLUTE,
  ];
}

export function formatPose(pose: Pose): string {
  return `X ${pose.x.toFixed(2)}   Y ${pose.y.toFixed(2)}   Z ${pose.z.toFixed(2)}`;
}

export function timeoutForCommand(command: string): number {
  const text = command.trim();
  if (/^(G0|G00|G1|G01|G2|G02|G3|G03|G28|G4|G04|M400|M109|M190)\b/i.test(text)) {
    return 120_000;
  }
  if (/^M118\b/i.test(text)) return 8_000;
  return 15_000;
}
