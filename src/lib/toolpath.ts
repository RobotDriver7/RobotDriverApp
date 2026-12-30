import { isMotionCommand } from "./gcode";
import { applyLaserCommand, emptyLaser, type LaserState, type PowerScale } from "./laser";
import type { Pose } from "./protocol";

export interface PathPoint extends Pose {
  feed: number;
  rapid: boolean;
  laserOn: boolean;
  power: number;
}

export interface PathSegment {
  from: PathPoint;
  to: PathPoint;
  burn: boolean;
  power: number;
}

export interface SimulatedPath {
  points: PathPoint[];
  segments: PathSegment[];
  bounds: { minX: number; minY: number; maxX: number; maxY: number; minZ: number; maxZ: number } | null;
}

function axis(command: string, letter: string): number | null {
  const match = command.match(new RegExp(`(?:^|\\s)${letter}\\s*(-?\\d*\\.?\\d+)`, "i"));
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isFinite(value) ? value : null;
}

function codeOf(command: string): string {
  return command.trim().match(/^([GMT]\d+)/i)?.[1]?.toUpperCase() ?? "";
}

export function simulatePath(
  commands: readonly { command: string }[],
  start: Pose,
  scale: PowerScale,
): SimulatedPath {
  let absolute = true;
  let millimeters = true;
  let feed = 2400;
  let laser = emptyLaser();
  let pose: Pose = { ...start };
  const points: PathPoint[] = [
    { ...pose, feed, rapid: true, laserOn: false, power: 0 },
  ];
  const segments: PathSegment[] = [];

  const unit = (value: number) => (millimeters ? value : value * 25.4);

  for (const item of commands) {
    const command = item.command;
    const code = codeOf(command);
    laser = applyLaserCommand(laser, command, scale);

    if (code === "G90") absolute = true;
    else if (code === "G91") absolute = false;
    else if (code === "G21") millimeters = true;
    else if (code === "G20") millimeters = false;

    const nextFeed = axis(command, "F");
    if (nextFeed !== null) feed = nextFeed;

    if (!isMotionCommand(command) && code !== "G0" && code !== "G1") continue;
    if (code === "G28") continue;

    const x = axis(command, "X");
    const y = axis(command, "Y");
    const z = axis(command, "Z");
    if (x === null && y === null && z === null) continue;

    const next: Pose = {
      x: x === null ? pose.x : absolute ? unit(x) : pose.x + unit(x),
      y: y === null ? pose.y : absolute ? unit(y) : pose.y + unit(y),
      z: z === null ? pose.z : absolute ? unit(z) : pose.z + unit(z),
    };
    const rapid = code === "G0" || code === "G00";
    const burn = !rapid && laser.on && laser.power > 0;
    const from = points[points.length - 1]!;
    const to: PathPoint = {
      ...next,
      feed,
      rapid,
      laserOn: burn,
      power: burn ? laser.power : 0,
    };
    segments.push({ from, to, burn, power: to.power });
    points.push(to);
    pose = next;
  }

  if (points.length < 2) {
    return { points, segments, bounds: null };
  }

  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (const point of points) {
    minX = Math.min(minX, point.x);
    minY = Math.min(minY, point.y);
    minZ = Math.min(minZ, point.z);
    maxX = Math.max(maxX, point.x);
    maxY = Math.max(maxY, point.y);
    maxZ = Math.max(maxZ, point.z);
  }
  return { points, segments, bounds: { minX, minY, maxX, maxY, minZ, maxZ } };
}

export function pointAlong(path: SimulatedPath, t: number): PathPoint {
  if (path.points.length === 0) {
    return { x: 0, y: 180, z: 0, feed: 0, rapid: true, laserOn: false, power: 0 };
  }
  if (path.segments.length === 0) return path.points[0]!;
  const clamped = Math.min(1, Math.max(0, t));
  const lengths = path.segments.map((segment) =>
    Math.hypot(segment.to.x - segment.from.x, segment.to.y - segment.from.y, segment.to.z - segment.from.z),
  );
  const total = lengths.reduce((sum, value) => sum + value, 0) || 1;
  let remain = clamped * total;
  for (let i = 0; i < path.segments.length; i++) {
    const length = lengths[i] ?? 0;
    const segment = path.segments[i]!;
    if (remain <= length || i === path.segments.length - 1) {
      const u = length < 1e-6 ? 1 : remain / length;
      return {
        x: segment.from.x + (segment.to.x - segment.from.x) * u,
        y: segment.from.y + (segment.to.y - segment.from.y) * u,
        z: segment.from.z + (segment.to.z - segment.from.z) * u,
        feed: segment.to.feed,
        rapid: segment.to.rapid,
        laserOn: segment.burn,
        power: segment.power,
      };
    }
    remain -= length;
  }
  return path.points[path.points.length - 1]!;
}
