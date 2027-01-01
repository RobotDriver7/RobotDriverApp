/** Choose the real HUENIT camera whenever one is present. Mock is only the fallback. */

export type CameraSourceKind = "real-usb" | "real-arm" | "mock" | "none";

export interface CameraSourceInput {
  realUsbCamera: boolean;
  armLinkOpen: boolean;
  armIsMock: boolean;
  bridgeHeard: boolean;
}

export interface CameraSourceChoice {
  kind: CameraSourceKind;
  mock: boolean;
  label: string;
}

export function chooseCameraSource(input: CameraSourceInput): CameraSourceChoice {
  if (input.realUsbCamera) {
    return { kind: "real-usb", mock: false, label: "Real HUENIT camera on USB" };
  }
  if (input.armLinkOpen && !input.armIsMock) {
    return {
      kind: "real-arm",
      mock: false,
      label: input.bridgeHeard
        ? "Real HUENIT camera through the arm"
        : "Real arm connected. Hold the unlabeled camera button about 2 seconds if no picture arrives.",
    };
  }
  if (input.armIsMock) {
    return { kind: "mock", mock: true, label: "Mock camera. No real camera is connected." };
  }
  return { kind: "none", mock: false, label: "No camera connected." };
}

/** Mock is allowed only when no real camera USB device and no real arm are present. */
export function mockCameraAllowed(input: Pick<CameraSourceInput, "realUsbCamera" | "armLinkOpen" | "armIsMock">): boolean {
  return !input.realUsbCamera && !(input.armLinkOpen && !input.armIsMock);
}
