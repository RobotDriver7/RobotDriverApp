/**
 * HUENIT AI camera buttons, named as printed on the owner's unit.
 * Official HUENIT docs call these Power/Reset and the general-purpose Button.
 * Neither bridge.py nor main.py reads a GPIO: stock firmware starts /flash/main.py
 * only after the general button is held at the home screen.
 */

export const CAMERA_STANDBY_BUTTON = "Standby";
export const CAMERA_RUN_BUTTON = "the unlabeled button";

/** Hold the unlabeled button this long to start the installed camera script. */
export const CAMERA_RUN_HOLD_MS = 2000;

export const CAMERA_BUTTON_GUIDE =
  "Two buttons sit on the camera. Standby is power/reset: a short press stops a running script and returns to the HUENIT home screen. The unlabeled button starts uploaded code: hold it about 2 seconds at the home screen. A short press of the unlabeled button does not start the script.";

export const CAMERA_START_SCRIPT =
  "RobotDriver starts when the camera powers on. To return from the stock HUENIT screen, hold the unlabeled button about 2 seconds. Do not press Standby for that step. Amber eyes mean the launcher failed.";

export const CAMERA_RESET_STANDBY =
  "If the camera stays on the loading screen, short-press Standby once and wait for the home screen. If it is still stuck, unplug the camera, wait 5 seconds, and connect it again to the phone or to the arm.";

export const CAMERA_STOP_SCRIPT =
  "To leave the camera script and return to the HUENIT home screen, short-press Standby once.";

export function cameraButtonForStep(step: "start-script" | "reset" | "stop-script" | "home"): string {
  if (step === "start-script") return CAMERA_START_SCRIPT;
  if (step === "reset") return CAMERA_RESET_STANDBY;
  if (step === "stop-script") return CAMERA_STOP_SCRIPT;
  return CAMERA_BUTTON_GUIDE;
}
