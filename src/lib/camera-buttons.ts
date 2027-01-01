/**
 * HUENIT AI camera buttons. The proven launch is the stock path:
 * Standby once to HUENIT home, then hold the unlabeled button about 2 seconds.
 * Stock firmware then starts /flash/main.py. Auto-launch stays off.
 */

export const CAMERA_STANDBY_BUTTON = "Standby";
export const CAMERA_RUN_BUTTON = "the unlabeled button";

/** Hold the unlabeled button at HUENIT home so stock firmware starts main.py. */
export const CAMERA_RUN_HOLD_MS = 2000;

export const CAMERA_BUTTON_GUIDE =
  "Press Standby once to reach HUENIT home. Hold the unlabeled button for 2 seconds. Stock firmware starts the camera script.";

export const CAMERA_START_SCRIPT =
  "Press Standby once to reach HUENIT home. Hold the unlabeled button for 2 seconds. The picture is taken over the phone USB cable. The arm is not used.";

export const CAMERA_RESET_STANDBY =
  "If the loading screen stays stuck, short-press Standby once.";

export const CAMERA_STOP_SCRIPT =
  "Short-press Standby to return to HUENIT home. Hold the unlabeled button for 2 seconds to start RobotDriver again.";

export function cameraButtonForStep(step: "start-script" | "reset" | "stop-script" | "home"): string {
  if (step === "start-script") return CAMERA_START_SCRIPT;
  if (step === "reset") return CAMERA_RESET_STANDBY;
  if (step === "stop-script") return CAMERA_STOP_SCRIPT;
  return CAMERA_BUTTON_GUIDE;
}
