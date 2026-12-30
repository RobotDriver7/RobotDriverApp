import type { Pose } from "./protocol";
import { taughtBandAt, type TaughtBand } from "./teach-limits";

/** Stay this far inside the official software limit unless Jeff has taught the real stops. */
export const REACH_MARGIN_MM = 4;
const TAUGHT_MARGIN_MM = 2;

let taughtBands: TaughtBand[] = [];

export function setTaughtBands(bands: readonly TaughtBand[]): void {
  taughtBands = [...bands];
}

export function currentTaughtBands(): readonly TaughtBand[] {
  return taughtBands;
}

/**
 * Reachable workspace used by HUENIT LAB and firmware 2.1.0.
 *
 * Sources:
 * - Official LAB 1.0.262 `robot.py` `checkXYZ()` rejects a pose when
 *   `y < 0` and `(-y) / hypot(x, y) > 0.98`. That leaves a rear dead
 *   wedge of about 23°, so the usable base sweep is about 337°, not a
 *   full circle. The same file's radial/Z polynomial is copied below.
 * - Firmware 2.1.0 from gganada/Huenit_update_repo stores the same
 *   constants (213.44, 2.182, 9.066, 100.1, 224.566, 3.241, 150) and
 *   the float 0.98, and reports `No reachable to X` / `POS REJECT: unreachable`.
 * - ledicarus/huenit-control-center `huenit.py` ports that official check,
 *   including the 0.98 rear limit.
 * - LAB 2.1.2 Blockly `checkXYZ` keeps the polynomial, but its angle
 *   test is written as `-0.93 > ix` and never rejects a pose. The
 *   official Python SDK and firmware constant are the limits used here.
 *
 * Published figures are wider marketing envelopes, not the software
 * check: arm reach 390 mm without a module; laser working range
 * "425 mm radius x 220°" (CNX Software / HUENIT spec sheet); Yanko
 * Design says the arm rotates up to 200°. The owner estimate of about
 * 270° sits between those figures and the software check. The 0–270°
 * limit in the SDK is the suction wrist (`M9996`), not the base.
 *
 * At Z = 0 the official check reaches about 123–377 mm in front of the
 * base. Inner and outer radius change with Z.
 */
export const REAR_COS_LIMIT = 0.98;
export const BASE_SWEEP_DEG = (2 * Math.acos(-REAR_COS_LIMIT) * 180) / Math.PI;

export const ENVELOPE_SOURCE =
  "Official HUENIT checkXYZ, also stored in firmware 2.1.0: rear limit (-Y)/radius > 0.98, about 337° of base sweep. Brochure figures of 200–220° and 425 mm are not the software limit.";

export function radialDistance(x: number, y: number): number {
  return Math.hypot(x, y);
}

/** Azimuth from +Y, positive toward +X, in degrees. */
export function azimuthDeg(x: number, y: number): number {
  return (Math.atan2(x, y) * 180) / Math.PI;
}

/** Official LAB / firmware checkXYZ, before the safety margin or taught stops. */
export function officialReachable(x: number, y: number, z: number): boolean {
  const leng = radialDistance(x, y);
  if (leng <= 213.44 && z >= 2.182) {
    let ok = false;
    if (z <= 9.066) {
      ok = leng > 61 + Math.sqrt(Math.max(0, 55 * 55 - (z - 30) ** 2));
    } else if (z <= 100.1) {
      ok = leng > Math.sqrt(Math.max(0, 152 * 152 - (z - 147) ** 2)) + 48;
    } else {
      ok = leng > Math.sqrt(Math.max(0, 3600 - (z - 148) ** 2)) + 153.5;
    }
    if (!ok) return false;
  } else if (leng <= 224.566 && z <= 3.241) {
    if (!(leng > Math.sqrt(Math.max(0, 144 * 144 - (z + 138) ** 2)) + 81)) return false;
  } else if (!(leng < (16500 + 100 * z) / 17 && (leng - 228) ** 2 + (z + 4) ** 2 < 150 * 150)) {
    return false;
  }
  if (y < 0 && leng > 0 && -y / leng > REAR_COS_LIMIT) return false;
  return true;
}

export function reachable(x: number, y: number, z: number): boolean {
  const leng = radialDistance(x, y);
  if (y < 0 && leng > 0 && -y / leng > REAR_COS_LIMIT) return false;
  const taught = taughtBandAt(taughtBands, z);
  if (taught) {
    return leng >= taught.inner + TAUGHT_MARGIN_MM && leng <= taught.outer - TAUGHT_MARGIN_MM;
  }
  if (!officialReachable(x, y, z)) return false;
  const band = officialBandAt(z, azimuthDeg(x, y));
  if (!band) return false;
  return leng >= band.inner + REACH_MARGIN_MM && leng <= band.outer - REACH_MARGIN_MM;
}

export function poseReachable(pose: Pose): boolean {
  return reachable(pose.x, pose.y, pose.z);
}

function officialBandAt(z: number, azimuth: number): RadiusBand | null {
  const rad = (azimuth * Math.PI) / 180;
  const sin = Math.sin(rad);
  const cos = Math.cos(rad);
  let inner = Infinity;
  let outer = -Infinity;
  for (let radius = 1; radius <= 460; radius += 1) {
    if (officialReachable(radius * sin, radius * cos, z)) {
      inner = Math.min(inner, radius);
      outer = Math.max(outer, radius);
    }
  }
  if (!Number.isFinite(inner) || outer < inner) return null;
  return { inner, outer };
}

export interface RadiusBand {
  inner: number;
  outer: number;
}

/** Inner and outer reachable radius straight ahead (+Y) at this Z, or null if none. */
export function radiusBandAt(z: number, azimuth = 0): RadiusBand | null {
  const rad = (azimuth * Math.PI) / 180;
  const sin = Math.sin(rad);
  const cos = Math.cos(rad);
  let inner = Infinity;
  let outer = -Infinity;
  for (let radius = 1; radius <= 460; radius += 1) {
    if (reachable(radius * sin, radius * cos, z)) {
      inner = Math.min(inner, radius);
      outer = Math.max(outer, radius);
    }
  }
  if (!Number.isFinite(inner) || outer < inner) return null;
  return { inner, outer };
}

export interface EnvelopeSample {
  azimuthDeg: number;
  inner: number;
  outer: number;
}

/** Sector outline at one Z, sampled across the allowed base sweep. */
export function sampleEnvelope(z: number, stepDeg = 4): EnvelopeSample[] {
  const limit = BASE_SWEEP_DEG / 2;
  const samples: EnvelopeSample[] = [];
  for (let azimuth = -limit; azimuth <= limit + 1e-6; azimuth += stepDeg) {
    const band = radiusBandAt(z, azimuth);
    if (band) samples.push({ azimuthDeg: azimuth, inner: band.inner, outer: band.outer });
  }
  return samples;
}

export function firstUnreachable(points: readonly Pose[], stepMm = 4): Pose | null {
  if (points.length === 0) return null;
  if (!poseReachable(points[0]!)) return points[0]!;
  for (let i = 1; i < points.length; i++) {
    const from = points[i - 1]!;
    const to = points[i]!;
    const span = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
    const steps = Math.max(1, Math.ceil(span / stepMm));
    for (let step = 1; step <= steps; step++) {
      const t = step / steps;
      const pose = {
        x: from.x + (to.x - from.x) * t,
        y: from.y + (to.y - from.y) * t,
        z: from.z + (to.z - from.z) * t,
      };
      if (!poseReachable(pose)) return pose;
    }
  }
  return null;
}

/**
 * How far a pose sits outside the reachable sector.
 * 0 means the pose is reachable. Larger values are farther outside.
 */
export function reachPenalty(pose: Pose): number {
  if (poseReachable(pose)) return 0;
  const radius = radialDistance(pose.x, pose.y);
  const azimuth = azimuthDeg(pose.x, pose.y);
  const band = radiusBandAt(pose.z, azimuth);
  let penalty = 0;
  if (!band) penalty += 40 + Math.abs(pose.z);
  else if (radius < band.inner) penalty += band.inner - radius;
  else if (radius > band.outer) penalty += radius - band.outer;
  if (pose.y < 0 && radius > 0 && -pose.y / radius > REAR_COS_LIMIT) {
    penalty += 20 + (-pose.y / radius - REAR_COS_LIMIT) * 80;
  }
  if (penalty === 0) penalty = 1;
  return penalty;
}

export function envelopeMessage(pose: Pose): string {
  const band = radiusBandAt(pose.z);
  const reach = band ? ` At Z ${pose.z.toFixed(1)} the arm reaches about ${band.inner.toFixed(0)}–${band.outer.toFixed(0)} mm in front of the base.` : "";
  return `X${pose.x.toFixed(1)} Y${pose.y.toFixed(1)} Z${pose.z.toFixed(1)} is outside the arm's reachable sector.${reach} Move the job inward, or raise or lower Z.`;
}
