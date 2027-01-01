/** Teach uses the HUENIT camera or the mock camera. It does not use the phone camera. */

export type TeachCameraKind = "huenit" | "none";

export interface TeachCameraChoice {
  kind: TeachCameraKind;
  label: string;
  huenitOnly: boolean;
}

export function chooseTeachCamera(input: { huenitUsb: boolean; huenitBridge: boolean; mock?: boolean }): TeachCameraChoice {
  if (input.mock) {
    return { kind: "huenit", label: "Mock camera", huenitOnly: true };
  }
  if (input.huenitUsb || input.huenitBridge) {
    return { kind: "huenit", label: "HUENIT camera", huenitOnly: true };
  }
  return { kind: "none", label: "HUENIT camera not connected", huenitOnly: true };
}
