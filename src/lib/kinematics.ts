import type { Pose } from "./protocol";

/**
 * Planar model fitted to firmware joint readouts by the community control-center
 * kinematics (RMS 0.05 mm). Joint limits are not published, so the reachable
 * sector still comes from the official checkXYZ, not from these lengths alone.
 *
 * r = 81.78 + 149.94*cos(B) + 150.09*cos(C - 90)
 * z = 0.16 + 149.94*sin(B) + 150.09*sin(C - 90)
 */
export const ARM_MODEL = {
  shoulderHeight: 100,
  shoulderRadial: 81.779,
  upper: 149.939,
  forearm: 150.091,
  toolDrop: 42,
  z0: 0.162,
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
  const dx = radial - ARM_MODEL.shoulderRadial;
  const dz = pose.z - ARM_MODEL.z0;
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
  const shoulder = Math.atan2(tz, tx) + Math.acos(Math.min(1, Math.max(-1, cosShoulder)));

  return {
    yaw,
    shoulder,
    elbow,
    reachable,
    wrist: { x: pose.x, y: pose.y, z: pose.z },
  };
}

export function homeReachable(): boolean {
  return inverseKinematics({ x: 0, y: 180, z: 30 }).reachable;
}
