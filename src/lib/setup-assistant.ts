import { CAMERA_BRIDGE_VERSION } from "./camera-bridge";
import { ENVELOPE_SOURCE, REAR_COS_LIMIT } from "./envelope";
import type { Pose } from "./protocol";

export const SETUP_Z_RAISE_MM = 5;
export const RECOMMENDED_SPEED_MULTIPLIER = "M220 S800";
export const RECOMMENDED_ACCEL = "M204 P120 R120 T120";

export type SetupStepState = "wait" | "active" | "done" | "fail";

export interface SetupStep {
  id: string;
  label: string;
  state: SetupStepState;
}

export function cameraNeedsUpdate(installed: number, bundled = CAMERA_BRIDGE_VERSION): boolean {
  return !(installed >= bundled && installed > 0);
}

export function cameraSetupSteps(needsUpdate: boolean): SetupStep[] {
  const steps: SetupStep[] = [
    { id: "open", label: "Open the camera", state: "wait" },
    { id: "repl", label: "Talk to the camera", state: "wait" },
    { id: "version", label: "Read the installed version", state: "wait" },
  ];
  if (needsUpdate) {
    steps.push(
      { id: "backup", label: "Back up the camera software", state: "wait" },
      { id: "install", label: "Install update", state: "wait" },
      { id: "verify", label: "Check the new version", state: "wait" },
    );
  }
  steps.push(
    { id: "wait", label: "Wait for the camera script", state: "wait" },
    { id: "countdown", label: "Countdown", state: "wait" },
    { id: "frame", label: "Take a test picture", state: "wait" },
    { id: "done", label: "Camera is ready", state: "wait" },
  );
  return steps;
}

export function armSetupSteps(): SetupStep[] {
  return [
    { id: "open", label: "Connect the arm over USB", state: "wait" },
    { id: "firmware", label: "Read firmware info", state: "wait" },
    { id: "pose", label: "Confirm the arm position", state: "wait" },
    { id: "selftest", label: "Raise Z a little, then return", state: "wait" },
    { id: "reach", label: "Check the reach limits", state: "wait" },
    { id: "bluetooth", label: "Save the Bluetooth name", state: "wait" },
    { id: "defaults", label: "Set speed and acceleration", state: "wait" },
    { id: "done", label: "Arm summary", state: "wait" },
  ];
}

/** Z-only self-test. Never G28, and never an X or Y word. */
export function armSelfTestCommands(pose: Pose, raiseMm = SETUP_Z_RAISE_MM): string[] {
  const raised = Number((pose.z + raiseMm).toFixed(3));
  const back = Number(pose.z.toFixed(3));
  return ["G90", "G21", `G1 Z${raised} F90`, "M400", `G1 Z${back} F90`, "M400"];
}

export function selfTestStayedOnZ(before: Pose, after: Pose): boolean {
  return Math.abs(after.x - before.x) < 0.6 && Math.abs(after.y - before.y) < 0.6;
}

export function reachCheckSummary(firmware: string): string {
  const text = firmware.trim() || "no firmware reply";
  const known = /2\.1|HUENIT|Marlin/i.test(text);
  const table = `Reach table: rear limit ${REAR_COS_LIMIT}, ${ENVELOPE_SOURCE}`;
  if (known) return `Firmware reply matches the reach table this app uses. ${text}. ${table}`;
  return `Firmware reply: ${text}. This app still uses the firmware 2.1.0 reach table. ${table}`;
}

export function markStep(steps: SetupStep[], id: string, state: SetupStepState): SetupStep[] {
  return steps.map((step) => (step.id === id ? { ...step, state } : step));
}

export function renderSetupSteps(steps: readonly SetupStep[]): string {
  return steps.map((step) => {
    const mark = step.state === "done" ? "✓" : step.state === "fail" ? "!" : step.state === "active" ? "…" : "○";
    return `<li class="setup-step ${step.state}" data-step="${step.id}"><span>${mark}</span> ${step.label}</li>`;
  }).join("");
}
