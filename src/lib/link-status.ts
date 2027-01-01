import type { CameraSourceChoice } from "./camera-source";

export function armStatusLabel(link: "usb" | "ble" | "mock" | null, open: boolean): string {
  if (!open || !link) return "Arm: offline";
  if (link === "mock") return "Arm: mock";
  if (link === "usb") return "Arm: USB";
  return "Arm: Bluetooth";
}

export function cameraStatusLabel(choice: CameraSourceChoice): string {
  if (choice.kind === "real-usb") return "Camera: phone USB";
  if (choice.kind === "real-arm") return "Camera: on arm";
  if (choice.kind === "mock") return "Camera: mock";
  return "Camera: none";
}

export function formatSplitStatus(input: {
  arm: string;
  camera: string;
  pose?: string;
  laser: string;
}): string {
  const pose = input.pose ? `, ${input.pose}` : "";
  return `${input.arm}${pose} · ${input.camera} · ${input.laser}`;
}
