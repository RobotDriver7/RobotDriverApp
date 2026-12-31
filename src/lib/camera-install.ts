import type { BytePort } from "./bytes";
import { CAMERA_BRIDGE_VERSION } from "./camera-bridge";
import { logBle } from "./bluetooth";
import {
  CAMERA_REPL_BAUD,
  CAMERA_REPL_BAUDS,
  RawRepl,
  downloadText,
  enterRaw,
  execRaw,
  pulseCameraReset,
  readCameraFile,
  rememberCameraBackup,
  rememberedCameraBackup,
  sleep,
  verifyCameraFile,
  writeCameraFile,
} from "./camera-repl";
import { CameraUsbPort, requestCameraUsbDevice } from "./camera-usb";
import { FtdiPort, isArmUsbSerial, isCameraUsbSerial, type FtdiUsbDevice } from "./ftdi";
import { usbRole } from "./usb-role";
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
  replReady: boolean;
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

export function cameraInstallReplReady(): boolean {
  return !!session?.replReady;
}

export function cameraInstallStatusText(): string {
  if (!session) return "No camera connected.";
  if (!session.replReady) return `Connected to ${session.info.label}. Raw REPL is not ready, so backup stays blocked.`;
  return session.info.mock ? `${session.info.label}. No hardware is used.` : session.info.label;
}

async function prepareCameraUart(port: BytePort, baud: number): Promise<void> {
  if (port.setBaud) await port.setBaud(baud);
  try {
    await port.setSignals?.({ dataTerminalReady: false, requestToSend: false });
  } catch {
    // Some hosts do not expose modem lines.
  }
}

async function enterCameraRepl(active: CameraSession, onStatus: (text: string) => void): Promise<void> {
  onStatus(`Connected to ${active.info.label}. Interrupting the camera app…`);
  logBle(`camera USB open ${active.info.label}`);
  await enterRaw(active.repl, {
    bauds: CAMERA_REPL_BAUDS,
    fast: active.info.mock,
    setBaud: (baud) => prepareCameraUart(active.port, baud),
    reset: async () => {
      logBle("camera RTS reset pulse, then DTR and RTS off");
      await pulseCameraReset(active.port, active.info.mock);
    },
    log: logBle,
  });
  active.replReady = true;
}

export function cameraBackupReady(): boolean {
  return backedUp && !!rememberedCameraBackup().trim();
}

async function openGrantedCamera(): Promise<{ port: BytePort; info: CameraPortInfo } | null> {
  if (!navigator.usb) return null;
  const devices = await navigator.usb.getDevices();
  const device = devices.find((item) => usbRole(item) === "camera");
  if (!device) return null;
  const port = device.vendorId === 0x0403
    ? new FtdiPort(device as FtdiUsbDevice, CAMERA_REPL_BAUD, false)
    : new CameraUsbPort(device as ConstructorParameters<typeof CameraUsbPort>[0], CAMERA_REPL_BAUD);
  await port.open();
  return { port, info: { label: cameraSerialLabel(device), mock: false } };
}

async function openCameraPort(preferMock: boolean, preferGranted = false): Promise<{ port: BytePort; info: CameraPortInfo }> {
  if (preferMock) {
    mockCamera ??= new MockCameraPort();
    return { port: mockCamera, info: { label: "Mock camera HUECAM", mock: true } };
  }
  if (preferGranted) {
    const granted = await openGrantedCamera();
    if (granted) return granted;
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
  throw new Error("Use the Android app or a PC. This browser cannot open the camera USB connection.");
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

export async function connectCameraInstall(onStatus: (text: string) => void, preferMock = false, preferGranted = false): Promise<CameraPortInfo> {
  await disconnectCameraInstall();
  const opened = await openCameraPort(preferMock, preferGranted);
  const repl = new RawRepl(opened.port);
  await opened.port.start?.((chunk) => repl.feed(chunk), () => undefined);
  session = { port: opened.port, repl, info: opened.info, replReady: false };
  try {
    await enterCameraRepl(session, onStatus);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Camera did not answer raw REPL.";
    logBle(`camera REPL failed while USB stayed open: ${message}`);
    onStatus(message);
    throw error;
  }
  onStatus(`Camera ready on ${opened.info.label}.`);
  return opened.info;
}

async function requireSession(onStatus: (text: string) => void, preferMock: boolean): Promise<CameraSession> {
  if (!(session && session.info.mock === preferMock)) {
    await connectCameraInstall(onStatus, preferMock);
  }
  if (!session) throw new Error("Connect the camera first.");
  if (!session.replReady) {
    try {
      await enterCameraRepl(session, onStatus);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Camera did not answer raw REPL.";
      throw new Error(`Backup stopped because the camera did not enter raw REPL.\n${message}`);
    }
  }
  if (!session.replReady) throw new Error("Backup stopped because the camera did not enter raw REPL.");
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
  if (!active.replReady) throw new Error("Backup stopped because the camera did not enter raw REPL.");
  onStatus("Reading the camera’s current main.py…");
  const current = await readCameraFile(active.repl, "/flash/main.py");
  if (!current.trim()) {
    backedUp = false;
    throw new Error("Backup failed. The camera main.py was empty or unreadable.");
  }
  const again = await readCameraFile(active.repl, "/flash/main.py");
  if (again !== current) {
    backedUp = false;
    throw new Error("Backup failed. The camera file changed while it was being read.");
  }
  downloadText("camera-main-backup.py", current);
  rememberCameraBackup(current);
  backedUp = true;
  onStatus("Backup saved on this phone and checked against the camera. You can export it.");
  return current;
}

export async function readInstalledCameraVersion(onStatus: (text: string) => void, preferMock = false): Promise<number> {
  const active = await requireSession(onStatus, preferMock);
  try {
    const bridge = await readCameraFile(active.repl, "/flash/bridge.py");
    const version = Number(bridge.match(/BRIDGE_VERSION\s*=\s*(\d+)/)?.[1] || 0);
    onStatus(version ? `Installed camera bridge version ${version}.` : "No camera bridge version was found.");
    return Number.isFinite(version) ? version : 0;
  } catch {
    onStatus("This camera has no bridge file yet.");
    return 0;
  }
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
  link.download = "RobotDriver-camera-bridge.zip";
  link.click();
  URL.revokeObjectURL(url);
}
