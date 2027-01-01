/**
 * HUENIT AI camera buttons. The owner launch is:
 * press Standby, wait about 10 seconds for the HUENIT software to load,
 * then hold the unlabeled button for about 2 seconds.
 * Stock firmware then starts /flash/main.py. Auto-launch stays off.
 */

export const CAMERA_STANDBY_BUTTON = "Standby";
export const CAMERA_RUN_BUTTON = "the unlabeled button";

/** HUENIT software load after Standby, before the unlabeled-button hold. */
export const CAMERA_LOAD_WAIT_MS = 10000;

/** Hold the unlabeled button so stock firmware starts main.py. */
export const CAMERA_RUN_HOLD_MS = 2000;

export const CAMERA_LAUNCH_SEQUENCE =
  "Press Standby, wait about 10 seconds for the HUENIT software to load, then hold the unlabeled button for about 2 seconds.";

export const CAMERA_BUTTON_GUIDE =
  `${CAMERA_LAUNCH_SEQUENCE} Stock firmware starts the camera script.`;

export const CAMERA_START_SCRIPT =
  `${CAMERA_LAUNCH_SEQUENCE} The picture is taken over the phone USB cable. The arm is not used.`;

export const CAMERA_RESET_STANDBY =
  "If the loading screen stays stuck, short-press Standby once.";

export const CAMERA_STOP_SCRIPT =
  `Short-press Standby to return to HUENIT home. ${CAMERA_LAUNCH_SEQUENCE}`;

export function cameraButtonForStep(step: "start-script" | "reset" | "stop-script" | "home"): string {
  if (step === "start-script") return CAMERA_START_SCRIPT;
  if (step === "reset") return CAMERA_RESET_STANDBY;
  if (step === "stop-script") return CAMERA_STOP_SCRIPT;
  return CAMERA_BUTTON_GUIDE;
}

export function cameraLaunchWaitText(remainingMs: number): string {
  const total = Math.max(0, Math.ceil(remainingMs / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = String(total % 60).padStart(2, "0");
  return `${CAMERA_LAUNCH_SEQUENCE} waiting ${minutes}:${seconds}`;
}
