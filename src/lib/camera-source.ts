/** Choose the real HUENIT camera whenever one is present. Mock is only the fallback. */

export type CameraSourceKind = "real-usb" | "real-arm" | "mock" | "none";

export interface CameraSourceInput {
  realUsbCamera: boolean;
  armLinkOpen: boolean;
  armIsMock: boolean;
  bridgeHeard: boolean;
  userAskedMockCamera: boolean;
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
  if (input.armLinkOpen && !input.armIsMock && input.bridgeHeard) {
    return { kind: "real-arm", mock: false, label: "Real HUENIT camera through the arm" };
  }
  if (input.userAskedMockCamera || input.armIsMock) {
    return { kind: "mock", mock: true, label: "Mock camera. No real camera is connected." };
  }
  if (input.armLinkOpen && !input.armIsMock) {
    return { kind: "real-arm", mock: false, label: "Real arm connected. Camera picture uses the arm link when the bridge is running." };
  }
  return { kind: "none", mock: false, label: "No camera connected." };
}

export function cameraSourceIsMock(choice: CameraSourceChoice): boolean {
  return choice.mock;
}
