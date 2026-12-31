import { isArmUsbSerial, isCameraUsbSerial } from "./ftdi";

export interface UsbInfoRow {
  vendorId: number;
  productId: number;
  manufacturer: string;
  product: string;
  serial: string;
  source: "usb" | "serial";
  permitted?: boolean;
}

export interface UsbInfoReport {
  vidPid: string;
  manufacturer: string;
  product: string;
  serial: string;
  chip: string;
  role: "camera" | "arm" | "unknown";
  installer: boolean;
  liveView: boolean;
  note: string;
}

function hexId(value: number): string {
  return value.toString(16).padStart(4, "0");
}

export function chipDriver(row: Pick<UsbInfoRow, "vendorId" | "productId" | "serial">): string {
  const serial = row.serial.toUpperCase();
  if (row.vendorId === 0x0403) return serial.includes("HUEARM") ? "FTDI arm" : "FTDI";
  if (row.vendorId === 0x1a86) return "CH340";
  if (row.vendorId === 0x10c4) return "CP210x";
  if (row.vendorId === 0x2341) return "Arduino CDC";
  return "Unknown serial bridge";
}

export function describeUsbDevice(row: UsbInfoRow, host: { installerApi: boolean; liveApi: boolean }): UsbInfoReport {
  const serial = row.serial || "";
  const arm = isArmUsbSerial({ serialNumber: serial }) || (row.vendorId === 0x0403 && row.productId === 0x6015 && !isCameraUsbSerial({ serialNumber: serial }));
  const camera = isCameraUsbSerial({ serialNumber: serial });
  const chip = chipDriver({ ...row, serial });
  const knownChip = chip !== "Unknown serial bridge";
  const role = arm ? "arm" : camera || knownChip ? "camera" : "unknown";
  const installer = host.installerApi && role !== "arm" && (camera || knownChip);
  const liveView = host.liveApi && role !== "arm" && (camera || knownChip);
  let note = "Plug the camera in and refresh. The serial is often HUECAM.";
  if (arm) note = "This is the arm. Live view and the camera installer need the camera port.";
  else if (!host.liveApi) note = "This browser cannot open USB. Use the Android app or Chrome on Android.";
  else if (liveView) note = "Installer and live view can open this device.";
  else note = "The chip is not recognized yet. Copy this readout so the driver can be added.";
  return {
    vidPid: `${hexId(row.vendorId)}:${hexId(row.productId)}`,
    manufacturer: row.manufacturer || "—",
    product: row.product || "—",
    serial: serial || "—",
    chip,
    role,
    installer,
    liveView,
    note,
  };
}

export function formatUsbInfo(reports: readonly UsbInfoReport[]): string {
  if (!reports.length) return "No USB devices are visible yet. Plug in the camera, allow USB, then refresh.";
  return reports.map((report, index) => [
    `Device ${index + 1}`,
    `VID:PID ${report.vidPid}`,
    `Manufacturer ${report.manufacturer}`,
    `Product ${report.product}`,
    `Serial ${report.serial}`,
    `Chip ${report.chip}`,
    `Role ${report.role}`,
    `Camera installer ${report.installer ? "supported" : "not supported"}`,
    `Live view ${report.liveView ? "supported" : "not supported"}`,
    report.note,
  ].join("\n")).join("\n\n");
}
