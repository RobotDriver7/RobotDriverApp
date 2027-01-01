/**
 * HUENIT AI camera buttons. The setup pop-up is the sequence used everywhere.
 * Setup starts the camera script itself. No button press is required for the picture.
 */

export const CAMERA_STANDBY_BUTTON = "Standby";
export const CAMERA_RUN_BUTTON = "the unlabeled button";

/** Hold the unlabeled button while the camera starts to skip RobotDriver for one power-on. */
export const CAMERA_RUN_HOLD_MS = 1000;

export const CAMERA_BUTTON_GUIDE =
  "Setup starts the camera script itself. No button press is required for the picture. To skip RobotDriver for one power-on, hold the unlabeled button while the camera starts. The next power-on returns to RobotDriver. If the loading screen stays stuck, short-press Standby once.";

export const CAMERA_START_SCRIPT =
  "Setup starts the camera script itself. No button press is required for the picture. Keep the camera plugged into the phone and tap Retry. The picture is taken over the phone USB cable. The arm is not used.";

export const CAMERA_RESET_STANDBY =
  "If the loading screen stays stuck, short-press Standby once.";

export const CAMERA_STOP_SCRIPT =
  "The camera menu can open the stock app for this visit only. Hold the unlabeled button about 2 seconds, or reconnect from this phone, to return. Only Restore original camera software turns auto-launch off.";

export function cameraButtonForStep(step: "start-script" | "reset" | "stop-script" | "home"): string {
  if (step === "start-script") return CAMERA_START_SCRIPT;
  if (step === "reset") return CAMERA_RESET_STANDBY;
  if (step === "stop-script") return CAMERA_STOP_SCRIPT;
  return CAMERA_BUTTON_GUIDE;
}
