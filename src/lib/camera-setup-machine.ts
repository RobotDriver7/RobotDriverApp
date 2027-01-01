import { cameraReplEcho, cameraScriptHeard, stockHomeHeard } from "./camera-wait";
import { CAMERA_BRIDGE_VERSION } from "./camera-bridge";

/** Camera states seen on the owner's hardware, plus the two mid-setup button actions. */
export type CameraSeenState =
  | "loading"
  | "stock-home"
  | "stock-repl"
  | "script-current"
  | "script-outdated"
  | "script-error"
  | "camera-on-arm"
  | "no-camera"
  | "standby-mid"
  | "button-mid";

export type CameraSetupMove =
  | "wait-home"
  | "enter-repl"
  | "picture"
  | "update"
  | "watch-phone"
  | "watch-again";

export interface CameraSetupObservation {
  text: string;
  cameraOnArm?: boolean;
  cameraOnPhone?: boolean;
  userStandby?: boolean;
  userHeldButton?: boolean;
}

/**
 * Detect the camera state from the bytes and the USB role.
 * An echoed CAMPING is the stock REPL, not our script.
 */
export function classifyCameraState(observation: CameraSetupObservation): CameraSeenState {
  if (observation.cameraOnArm && !observation.cameraOnPhone) return "camera-on-arm";
  if (observation.userHeldButton) return "button-mid";
  if (observation.userStandby) return "standby-mid";
  if (!observation.cameraOnPhone && !observation.text.trim()) return "no-camera";
  const hit = cameraScriptHeard(observation.text);
  if (hit && /ERR|error screen|Camera error/i.test(observation.text)) return "script-error";
  if (hit?.version && hit.version >= CAMERA_BRIDGE_VERSION) return "script-current";
  if (hit) return "script-outdated";
  if (cameraReplEcho(observation.text) || />>>|raw REPL/i.test(observation.text)) return "stock-repl";
  if (stockHomeHeard(observation.text)) return "stock-home";
  if (/10\s*%|loading/i.test(observation.text)) return "loading";
  if (!observation.text.trim()) return "no-camera";
  return "stock-home";
}

/** Every state continues on its own. None of these moves waits for a tap. */
export function nextCameraSetupMove(state: CameraSeenState): CameraSetupMove {
  if (state === "script-current" || state === "script-error" || state === "button-mid") return "picture";
  if (state === "script-outdated") return "update";
  if (state === "stock-home" || state === "stock-repl") return "enter-repl";
  if (state === "loading" || state === "standby-mid") return "wait-home";
  if (state === "camera-on-arm" || state === "no-camera") return "watch-phone";
  return "watch-again";
}

export const CAMERA_SETUP_STATES: readonly CameraSeenState[] = [
  "loading",
  "stock-home",
  "stock-repl",
  "script-current",
  "script-outdated",
  "script-error",
  "camera-on-arm",
  "no-camera",
  "standby-mid",
  "button-mid",
];
