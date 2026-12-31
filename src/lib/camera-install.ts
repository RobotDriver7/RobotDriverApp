import type { BytePort } from "./bytes";
import { CAMERA_BRIDGE_VERSION } from "./camera-bridge";
import {
  CAMERA_REPL_BAUD,
  RawRepl,
  downloadText,
  enterRaw,
  execRaw,
  readCameraFile,
  rememberCameraBackup,
  rememberedCameraBackup,
  sleep,
  verifyCameraFile,
  writeCameraFile,
} from "./camera-repl";
import { CameraUsbPort, requestCameraUsbDevice } from "./camera-usb";
import { FtdiPort, isArmUsbSerial, isCameraUsbSerial, type FtdiUsbDevice } from "./ftdi";
import { MockCameraPort } from "./mock-camera";
import { serialSupported, WebSerialPort } from "./web-serial";
import { zipStore } from "./zip-store";

export interface CameraPortInfo {
  label: string;
  mock: boolean;
}

interface CameraSession {
  port: BytePort;
  repl: RawRepl;
  info: CameraPortInfo;
}

let session: CameraSession | null = null;
let mockCamera: MockCameraPort | null = null;
let backedUp = false;

function cameraSerialLabel(info: { usbVendorId?: number; usbProductId?: number; serialNumber?: string; vendorId?: number; productId?: number }): string {
  const vid = (info.usbVendorId ?? info.vendorId ?? 0).toString(16).padStart(4, "0");
  const pid = (info.usbProductId ?? info.productId ?? 0).toString(16).padStart(4, "0");
  const serial = info.serialNumber ? ` ${info.serialNumber}` : "";
  if ((info.serialNumber || "").toUpperCase().includes("HUECAM")) return `Camera ${vid}:${pid}${serial}`;
  return `Serial ${vid}:${pid}${serial}`;
}

export function cameraInstallSupported(): boolean {
  return serialSupported() || !!navigator.usb;
}

export function cameraInstallConnected(): boolean {
  return !!session;
}

export function cameraBackupReady(): boolean {
  return backedUp && !!rememberedCameraBackup().trim();
}

async function openCameraPort(preferMock: boolean): Promise<{ port: BytePort; info: CameraPortInfo }> {
  if (preferMock) {
    mockCamera ??= new MockCameraPort();
    return { port: mockCamera, info: { label: "Mock camera HUECAM", mock: true } };
  }
  if (serialSupported() && navigator.serial) {
    const serialPort = await navigator.serial.requestPort();
    const info = serialPort.getInfo();
    const serial = ((info as { serialNumber?: string }).serialNumber || "").toUpperCase();
    if (serial.includes("HUEARM")) throw new Error("That port is the arm. Pick the camera port, often named HUECAM.");
    const port = new WebSerialPort(serialPort, CAMERA_REPL_BAUD);
    await port.open();
    return { port, info: { label: cameraSerialLabel(info), mock: false } };
  }
  if (navigator.usb) {
    const device = await requestCameraUsbDevice();
    if (isArmUsbSerial(device) && !isCameraUsbSerial(device)) {
      throw new Error("That USB device is the arm. Pick the camera, often named HUECAM.");
    }
    const port = device.vendorId === 0x0403
      ? new FtdiPort(device as FtdiUsbDevice, CAMERA_REPL_BAUD, false)
      : new CameraUsbPort(device, CAMERA_REPL_BAUD);
    await port.open();
    return { port, info: { label: cameraSerialLabel(device), mock: false } };
  }
  throw new Error("Camera install needs desktop Chrome or Edge, or Chrome on Android with a supported camera USB chip.");
}

export async function disconnectCameraInstall(): Promise<void> {
  if (!session) return;
  try {
    await session.repl.write("\x02");
  } catch {
    // Port may already be closed.
  }
  await session.port.close();
  session = null;
}

export async function connectCameraInstall(onStatus: (text: string) => void, preferMock = false): Promise<CameraPortInfo> {
  await disconnectCameraInstall();
  const opened = await openCameraPort(preferMock);
  const repl = new RawRepl(opened.port);
  await opened.port.start?.((chunk) => repl.feed(chunk), () => undefined);
  onStatus(`Connected to ${opened.info.label}. Interrupting the camera app…`);
  if ("setSignals" in opened.port && typeof opened.port.setSignals === "function") {
    try {
      await opened.port.setSignals({ dataTerminalReady: false, requestToSend: true });
      await sleep(200);
      await opened.port.setSignals({ dataTerminalReady: true, requestToSend: false });
      await sleep(opened.info.mock ? 20 : 1800);
    } catch {
      // Some camera chips do not expose modem signals.
    }
  }
  await enterRaw(repl);
  onStatus(`Camera ready on ${opened.info.label}.`);
  session = { port: opened.port, repl, info: opened.info };
  return opened.info;
}

async function requireSession(onStatus: (text: string) => void, preferMock: boolean): Promise<CameraSession> {
  if (session && session.info.mock === preferMock) return session;
  await connectCameraInstall(onStatus, preferMock);
  if (!session) throw new Error("Connect the camera first.");
  return session;
}

async function loadCameraText(path: string): Promise<string> {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`Could not load ${path}.`);
  return response.text();
}

async function readBridgeVersion(repl: RawRepl): Promise<number> {
  const text = (await execRaw(repl, "f=open('/flash/bridge.py')\ns=f.read()\nf.close()\nprint(s.split('BRIDGE_VERSION = ')[1].split()[0] if 'BRIDGE_VERSION = ' in s else '0')", 6000)).trim();
  const version = Number(text.split(/\s+/).pop());
  return Number.isFinite(version) ? version : 0;
}

export async function backupCameraMain(onStatus: (text: string) => void, preferMock = false): Promise<string> {
  const active = await requireSession(onStatus, preferMock);
  onStatus("Reading the camera’s current main.py…");
  const current = await readCameraFile(active.repl, "/flash/main.py");
  if (!current.trim()) {
    backedUp = false;
    throw new Error("Backup failed. The camera main.py was empty or unreadable.");
  }
  downloadText("camera-main-backup.py", current);
  rememberCameraBackup(current);
  backedUp = true;
  onStatus("Backup saved on this device. Install can continue.");
  return current;
}

export async function installCameraBridge(onStatus: (text: string) => void, preferMock = false): Promise<{ version: number; backup: string }> {
  const active = await requireSession(onStatus, preferMock);
  onStatus("Reading the camera’s current main.py…");
  const current = await readCameraFile(active.repl, "/flash/main.py");
  if (!current.trim()) {
    backedUp = false;
    throw new Error("Backup failed. Install stopped because the camera main.py could not be saved.");
  }
  downloadText("camera-main-backup.py", current);
  rememberCameraBackup(current);
  backedUp = true;
  const looksLikeBridge = current.includes("bridge.py") || current.includes("/flash/bridge.py");
  if (!looksLikeBridge) {
    await writeCameraFile(active.repl, "/flash/main.py.bak", current);
    await verifyCameraFile(active.repl, "/flash/main.py.bak", current);
  }
  onStatus("Backup saved. Writing the latest bridge…");
  const bridge = await loadCameraText("/camera/bridge.py");
  const main = await loadCameraText("/camera/main.py");
  await writeCameraFile(active.repl, "/flash/bridge.py", bridge);
  await verifyCameraFile(active.repl, "/flash/bridge.py", bridge);
  onStatus("bridge.py matched on read-back. Writing the launcher…");
  await writeCameraFile(active.repl, "/flash/main.py", main);
  await verifyCameraFile(active.repl, "/flash/main.py", main);
  const version = await readBridgeVersion(active.repl);
  if (!version) throw new Error("The camera did not report a bridge version after the write.");
  onStatus("Soft-resetting the camera…");
  try {
    await execRaw(active.repl, "import machine\nmachine.reset()", 2000);
  } catch {
    await active.repl.write("\x04");
  }
  await sleep(preferMock ? 20 : 1200);
  await disconnectCameraInstall();
  onStatus(`Bridge files verified. Installed version ${version}. The camera USB cable cannot hear the start reply. Remount the camera, press its button, then check the version over Bluetooth.`);
  return { version: version || CAMERA_BRIDGE_VERSION, backup: current };
}

export async function restoreCameraBridge(onStatus: (text: string) => void, preferMock = false): Promise<void> {
  const active = await requireSession(onStatus, preferMock);
  onStatus("Looking for the saved camera backup…");
  let backup = rememberedCameraBackup();
  if (!backup.trim()) {
    try {
      backup = await readCameraFile(active.repl, "/flash/main.py.bak");
    } catch {
      backup = "";
    }
  }
  if (!backup.trim()) {
    onStatus("No backup found. Restoring the bundled stock camera script…");
    backup = await loadCameraText("/camera/stock-main.py");
  } else {
    onStatus("Restoring the saved camera main.py…");
  }
  await writeCameraFile(active.repl, "/flash/main.py", backup);
  await verifyCameraFile(active.repl, "/flash/main.py", backup);
  try {
    await execRaw(active.repl, "import machine\nmachine.reset()", 2000);
  } catch {
    await active.repl.write("\x04");
  }
  await disconnectCameraInstall();
  onStatus("Original camera software restored. Remount the camera on the arm.");
}

export async function checkCameraBridgeVersion(onStatus: (text: string) => void, preferMock = false): Promise<number> {
  const active = await requireSession(onStatus, preferMock);
  const bridge = await readCameraFile(active.repl, "/flash/bridge.py");
  const version = Number(bridge.match(/BRIDGE_VERSION\s*=\s*(\d+)/)?.[1] || 0);
  if (!version) throw new Error("No camera bridge is installed on this camera.");
  const reported = await readBridgeVersion(active.repl);
  if (reported !== version) throw new Error("The camera bridge file and the version reply did not match.");
  onStatus(`Camera bridge version ${version}. This USB check reads the installed file. CAMREADY is confirmed later, after the camera is back on the arm.`);
  return version;
}

export async function downloadBridgeZip(): Promise<void> {
  const files = await Promise.all(
    ["bridge.py", "main.py", "stock-main.py", "README.md"].map(async (name) => ({
      name,
      text: await loadCameraText(`/camera/${name}`),
    })),
  );
  const blob = zipStore(files);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "robotdriver-camera-bridge.zip";
  link.click();
  URL.revokeObjectURL(url);
}
