import { CAMERA_BRIDGE_VERSION } from "./camera-bridge";
import { cameraNeedsUpdate } from "./setup-assistant";

export type CameraConnectPlan = "skip-install" | "start-only" | "install";

/** Decide the connect path from the live script reply and the file version. */
export function planCameraConnect(input: {
  pingVersion: number | null;
  fileVersion: number | null;
  bundled?: number;
}): CameraConnectPlan {
  const bundled = input.bundled ?? CAMERA_BRIDGE_VERSION;
  if (input.pingVersion && !cameraNeedsUpdate(input.pingVersion, bundled)) return "skip-install";
  if (input.fileVersion && !cameraNeedsUpdate(input.fileVersion, bundled)) return "start-only";
  return "install";
}

export function cameraConnectFailure(step: string, reason: string): string {
  return `${step} failed. ${reason}`;
}
