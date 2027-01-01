/** Teach uses the HUENIT camera when it is attached. Otherwise it uses the phone camera. */

export type TeachCameraKind = "huenit" | "phone";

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
  return { kind: "phone", label: "Phone camera", huenitOnly: false };
}
