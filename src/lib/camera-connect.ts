import { CAMERA_BRIDGE_VERSION } from "./camera-bridge";
import { cameraNeedsUpdate } from "./setup-assistant";

export type CameraConnectPlan = "skip-install" | "start-only" | "install";

/**
 * Decide the connect path from the live script reply and the files on the camera.
 * A running script version is not enough to skip install. The files must match too.
 */
export function planCameraConnect(input: {
  pingVersion: number | null;
  fileVersion: number | null;
  filesCurrent?: boolean;
  bundled?: number;
}): CameraConnectPlan {
  const bundled = input.bundled ?? CAMERA_BRIDGE_VERSION;
  const filesCurrent = input.filesCurrent ?? (
    input.fileVersion != null && !cameraNeedsUpdate(input.fileVersion, bundled)
  );
  const pingCurrent = !!input.pingVersion && !cameraNeedsUpdate(input.pingVersion, bundled);
  if (pingCurrent && filesCurrent) return "skip-install";
  if (filesCurrent) return "start-only";
  return "install";
}

export function cameraConnectFailure(step: string, reason: string): string {
  return `${step} failed. ${reason}`;
}
