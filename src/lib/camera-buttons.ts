/**
 * CanMV camera start. A normal boot runs /flash/boot.py and starts RobotDriver.
 * The phone can also start the script over the camera USB cable when it connects.
 */

export const CAMERA_STANDBY_BUTTON = "Standby";
export const CAMERA_RUN_BUTTON = "the unlabeled button";

/** HUENIT software load after Standby, before the unlabeled-button hold. */
export const CAMERA_LOAD_WAIT_MS = 10000;

/** Hold the unlabeled button so stock firmware starts main.py. */
export const CAMERA_RUN_HOLD_MS = 2000;

export const CAMERA_LAUNCH_SEQUENCE =
  "CanMV runs boot.py on a normal boot and starts RobotDriver. If the script is quiet, connect the camera to the phone and start it over USB.";

export const CAMERA_BUTTON_GUIDE =
  `${CAMERA_LAUNCH_SEQUENCE} The original boot.py stays in the backup.`;

export const CAMERA_START_SCRIPT =
  `${CAMERA_LAUNCH_SEQUENCE} The picture is taken over the phone USB cable. The arm is not used.`;

export const CAMERA_RESET_STANDBY =
  "If the loading screen stays stuck, short-press Standby once.";

export const CAMERA_STOP_SCRIPT =
  "The original camera software returns from Restore original camera software.";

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
