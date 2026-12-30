import type { Pose } from "./protocol";

/**
 * Visual model only. HUENIT does not publish link lengths.
 * Proportions are fitted so the official home pose (X0 Y180 Z0) and the
 * official checkXYZ envelope (about 123–377 mm at Z 0, rear limit 0.98) are reachable.
 * The firmware maps Cartesian G-code to joints internally.
 */
export const ARM_MODEL = {
  shoulderHeight: 100,
  shoulderRadial: 30,
  upper: 180,
  forearm: 190,
  toolDrop: 42,
} as const;

export interface JointPose {
  yaw: number;
  shoulder: number;
  elbow: number;
  reachable: boolean;
  wrist: Pose;
}

export function inverseKinematics(pose: Pose): JointPose {
  const yaw = Math.atan2(pose.x, pose.y);
  const radial = Math.hypot(pose.x, pose.y);
  const wristZ = pose.z + ARM_MODEL.toolDrop;
  const dx = radial - ARM_MODEL.shoulderRadial;
  const dz = wristZ - ARM_MODEL.shoulderHeight;
  const dist = Math.hypot(dx, dz);
  const maxReach = ARM_MODEL.upper + ARM_MODEL.forearm - 0.5;
  const minReach = Math.abs(ARM_MODEL.upper - ARM_MODEL.forearm) + 0.5;
  const reachable = dist <= maxReach && dist >= minReach && radial > 1;

  const clamped = Math.min(maxReach, Math.max(minReach, dist || minReach));
  const scale = dist > 1e-6 ? clamped / dist : 1;
  const tx = dx * scale;
  const tz = dz * scale;
  const reach = Math.hypot(tx, tz);

  const cosElbow =
    (ARM_MODEL.upper * ARM_MODEL.upper + ARM_MODEL.forearm * ARM_MODEL.forearm - reach * reach) /
    (2 * ARM_MODEL.upper * ARM_MODEL.forearm);
  const elbow = Math.PI - Math.acos(Math.min(1, Math.max(-1, cosElbow)));

  const cosShoulder =
    (ARM_MODEL.upper * ARM_MODEL.upper + reach * reach - ARM_MODEL.forearm * ARM_MODEL.forearm) /
    (2 * ARM_MODEL.upper * reach);
  const shoulder =
    Math.atan2(tz, tx) + Math.acos(Math.min(1, Math.max(-1, cosShoulder)));

  return {
    yaw,
    shoulder,
    elbow,
    reachable,
    wrist: { x: pose.x, y: pose.y, z: wristZ },
  };
}

export function homeReachable(): boolean {
  return inverseKinematics({ x: 0, y: 180, z: 0 }).reachable;
}
