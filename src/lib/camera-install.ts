import type { BytePort } from "./bytes";
import { CAMERA_BRIDGE_VERSION } from "./camera-bridge";
import { logBle } from "./bluetooth";
import {
  CAMERA_LIST_TIMEOUT_MS,
  CAMERA_REPL_BAUD,
  CAMERA_RESET_WAIT_MS,
  RawRepl,
  cameraBackupPaths,
  cameraFilePath,
  cameraListScript,
  chooseCameraRoot,
  downloadText,
  ensureRawRepl,
  enterRaw,
  execRaw,
  pulseCameraReset,
  listCameraNames,
  parseCameraListings,
  readCameraFile,
  relocateCameraSource,
  removeCameraFile,
  rememberCameraBackup,
  rememberCameraRoot,
  rememberedCameraBackup,
  rememberedCameraRoot,
  sleep,
  readBackCameraFile,
  verifyCameraFile,
  writeCameraFile,
} from "./camera-repl";
import { CameraUsbPort, requestCameraUsbDevice } from "./camera-usb";
import { FtdiPort, isArmUsbSerial, isCameraUsbSerial, type FtdiUsbDevice } from "./ftdi";
import { usbRole } from "./usb-role";
import { MockCameraPort } from "./mock-camera";
import { serialSupported, WebSerialPort } from "./web-serial";
import { noteCameraError, noteCameraFile, traceCameraPort, withCameraTimeout } from "./camera-trace";
import { zipStore } from "./zip-store";
import { base64ToBytes } from "./camera-repl";
import {
  CAMERA_ORIGINAL_EXPORT_NAME,
  cameraOriginalPaths,
  completeOriginalBootBackup,
  importOriginalStockBackup,
  knownStockBackupInput,
  looksLikeBridgeMain,
  looksLikeStockBoot,
  originalFromCameraCopies,
  readOriginalStockBackup,
  restorePlan,
  saveDatedCameraBackup,
  saveOriginalStockBackup,
  type OriginalStockBackup,
} from "./camera-backup";
import { readSharedBackup, saveSharedBackup } from "./native-link";
import { bundledOwnerOriginal } from "./stock-original";
import { CAMERA_RESET_STANDBY, CAMERA_START_SCRIPT } from "./camera-buttons";
import { CAMERA_HUENIT_BOOT_NAME, cameraBootCanStart, cameraBootKeepsStock, cameraBootStartsRobotDriver } from "./camera-boot";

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
let injectedPort: { port: BytePort; info: CameraPortInfo } | null = null;

/** Keep later setup steps on the same camera port. The serial simulator uses this. */
export function useCameraInstallPort(port: BytePort | null, info?: CameraPortInfo): void {
  injectedPort = port && info ? { port, info } : null;
}
let backedUp = false;
let cameraRoot = "/flash";
let backupFiles: string[] = [];
let originalBackupSkipped = false;

export function cameraBackupListing(): string {
  return backupFiles.join(", ");
}

export function cameraBackupCount(): number {
  return backupFiles.length;
}

export function cameraOriginalBackupSkipped(): boolean {
  return originalBackupSkipped;
}

export function cameraSnapshotScript(): string {
  return [
    "import sensor, ubinascii, gc",
    "gc.collect()",
    "sensor.reset()",
    "sensor.set_pixformat(sensor.RGB565)",
    "sensor.set_framesize(sensor.QVGA)",
    "sensor.set_windowing((320, 240))",
    "sensor.skip_frames(time=200)",
    "img=sensor.snapshot()",
    "img.compress(quality=40)",
    "img.save('/flash/rd.jpg')",
    "img=None",
    "gc.collect()",
    "f=open('/flash/rd.jpg','rb')",
    "f.seek(0, 2)",
    "n=f.tell()",
    "f.seek(0)",
    "print('SNAP %d' % n)",
    "while True:",
    "    chunk=f.read(45)",
    "    if not chunk:",
    "        break",
    "    print(ubinascii.b2a_base64(chunk).decode().strip())",
    "f.close()",
    "print('END')",
  ].join("\n");
}

export function parseCameraSnapshot(text: string): Uint8Array {
  const lines = text.replace(/\r/g, "").split("\n").map((line) => line.trim()).filter(Boolean);
  const header = lines.find((line) => line.startsWith("SNAP "));
  const size = Number(header?.slice(5));
  const start = lines.indexOf(header || "");
  const end = lines.indexOf("END");
  if (!header || !Number.isFinite(size) || start < 0 || end < 0) throw new Error("The camera did not return a picture.");
  const bytes = base64ToBytes(lines.slice(start + 1, end).join(""));
  if (bytes.length !== size || bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error("The camera picture was incomplete.");
  return bytes;
}

/** MaixPy cannot write the virtual root. Prefer /flash, then /sd, when that mount is present. */
function writableCameraRoot(listing: string, chosen: string): string {
  if (chosen !== "/") return chosen;
  const listings = parseCameraListings(listing);
  if (listings.find((item) => item.path === "/flash" && item.ok)) return "/flash";
  if (listings.find((item) => item.path === "/sd" && item.ok)) return "/sd";
  return chosen;
}

async function discoverCamera(repl: RawRepl): Promise<{ root: string; paths: string[]; listing: string }> {
  const listing = (await execRaw(repl, cameraListScript(), CAMERA_LIST_TIMEOUT_MS)).trim();
  logBle(`camera listing\n${listing || "(empty)"}`);
  const listings = parseCameraListings(listing);
  const chosen = chooseCameraRoot(listings);
  if (!chosen) throw new Error("Backup failed. The camera did not list /, /flash, or /sd.");
  const root = writableCameraRoot(listing, chosen);
  cameraRoot = root;
  rememberCameraRoot(root);
  return { root, paths: cameraBackupPaths(listings), listing };
}

async function readExistingFiles(repl: RawRepl, paths: readonly string[]): Promise<{ path: string; text: string }[]> {
  const files: { path: string; text: string }[] = [];
  for (const path of paths) {
    try {
      const text = await readCameraFile(repl, path);
      files.push({ path, text });
      logBle(`camera backup read ${path}: ${text.length} chars`);
    } catch (error) {
      logBle(`camera backup skip ${path}: ${error instanceof Error ? error.message : "missing"}`);
    }
  }
  return files;
}

function mainBackupText(files: readonly { path: string; text: string }[], root: string): string {
  const mainPath = cameraFilePath(root, "main.py");
  return files.find((file) => file.path === mainPath)?.text ?? "";
}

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
  if (!session.replReady) return `Connected to ${session.info.label}. The camera is not ready for backup yet.`;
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
    bauds: [CAMERA_REPL_BAUD, 1_500_000],
    fast: active.info.mock,
    attempts: active.info.mock ? 2 : 3,
    allowReset: !active.info.mock,
    reset: () => pulseCameraReset(active.port, active.info.mock),
    setBaud: (baud) => prepareCameraUart(active.port, baud),
    log: logBle,
  });
  active.replReady = true;
}

export function cameraBackupReady(): boolean {
  return !!readOriginalStockBackup() || (backedUp && !!rememberedCameraBackup().trim());
}

async function openGrantedCamera(): Promise<{ port: BytePort; info: CameraPortInfo } | null> {
  if (!navigator.usb) return null;
  const devices = await navigator.usb.getDevices();
  const device = devices.find((item) => usbRole(item) === "camera");
  if (!device) return null;
  const port = device.vendorId === 0x0403
    ? new FtdiPort(device as FtdiUsbDevice, CAMERA_REPL_BAUD, false)
    : new CameraUsbPort(device as ConstructorParameters<typeof CameraUsbPort>[0], CAMERA_REPL_BAUD);
  await withCameraTimeout("Camera USB open", 8000, port.open());
  const label = cameraSerialLabel(device);
  return { port: traceCameraPort(port, label, CAMERA_REPL_BAUD), info: { label, mock: false } };
}

async function openCameraPort(preferMock: boolean, preferGranted = false): Promise<{ port: BytePort; info: CameraPortInfo }> {
  if (injectedPort) {
    return { port: traceCameraPort(injectedPort.port, injectedPort.info.label, CAMERA_REPL_BAUD), info: injectedPort.info };
  }
  if (preferMock) {
    mockCamera ??= new MockCameraPort();
    return { port: traceCameraPort(mockCamera, "Mock camera HUECAM", CAMERA_REPL_BAUD), info: { label: "Mock camera HUECAM", mock: true } };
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
    await withCameraTimeout("Camera serial open", 8000, port.open());
    const label = cameraSerialLabel(info);
    return { port: traceCameraPort(port, label, CAMERA_REPL_BAUD), info: { label, mock: false } };
  }
  if (navigator.usb) {
    const device = await requestCameraUsbDevice();
    if (isArmUsbSerial(device) && !isCameraUsbSerial(device)) {
      throw new Error("That USB device is the arm. Pick the camera, often named HUECAM.");
    }
    const port = device.vendorId === 0x0403
      ? new FtdiPort(device as FtdiUsbDevice, CAMERA_REPL_BAUD, false)
      : new CameraUsbPort(device, CAMERA_REPL_BAUD);
    await withCameraTimeout("Camera USB open", 8000, port.open());
    const label = cameraSerialLabel(device);
    return { port: traceCameraPort(port, label, CAMERA_REPL_BAUD), info: { label, mock: false } };
  }
  throw new Error("Use the Android app or a PC. This browser cannot open the camera USB connection.");
}

export async function disconnectCameraInstall(interrupt = true): Promise<void> {
  if (!session) return;
  if (interrupt) {
    try {
      await session.repl.write("\x03");
      await session.repl.write("\x02");
    } catch {
      // Port may already be closed.
    }
  }
  try {
    await session.port.setSignals?.({ dataTerminalReady: false, requestToSend: false });
  } catch {
    // Leave modem lines released so the camera is not held in reset.
  }
  try {
    await session.port.close();
  } catch {
    // A soft reset can drop the USB port before it is closed.
  }
  session = null;
}

/** Attach an already open camera port. Tests use this with the serial simulator. */
export async function connectCameraInstallOnPort(
  port: BytePort,
  info: CameraPortInfo,
  onStatus: (text: string) => void,
): Promise<CameraPortInfo> {
  await disconnectCameraInstall();
  const repl = new RawRepl(port);
  await port.start?.((chunk) => repl.feed(chunk), () => undefined);
  session = { port, repl, info, replReady: false };
  try {
    await enterCameraRepl(session, onStatus);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Camera did not answer raw REPL.";
    logBle(`camera REPL failed while USB stayed open: ${message}`);
    onStatus(message);
    throw error;
  }
  onStatus(`Camera ready on ${info.label}.`);
  return info;
}

export async function connectCameraInstall(onStatus: (text: string) => void, preferMock = false, preferGranted = false): Promise<CameraPortInfo> {
  await disconnectCameraInstall();
  const opened = await openCameraPort(preferMock, preferGranted);
  return connectCameraInstallOnPort(opened.port, opened.info, onStatus);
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
      throw new Error(`Backup stopped because the camera did not answer.\n${message}`);
    }
  }
  if (!session.replReady) throw new Error("Backup stopped because the camera did not answer.");
  return session;
}

async function loadCameraText(path: string): Promise<string> {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`Could not load ${path}.`);
  return response.text();
}

async function readBridgeVersion(repl: RawRepl, root: string): Promise<number> {
  const path = cameraFilePath(root, "bridge.py");
  try {
    const text = await readCameraFile(repl, path);
    const version = Number(text.match(/BRIDGE_VERSION\s*=\s*(\d+)/)?.[1] || 0);
    return Number.isFinite(version) ? version : 0;
  } catch {
    return 0;
  }
}

function backupSummary(backup: OriginalStockBackup): string {
  return backup.hadMain
    ? backup.mainText
    : backup.files.map((file) => `# ${file.path}\n${file.text}`).join("\n");
}

async function persistOriginalBackup(repl: RawRepl, backup: OriginalStockBackup, onStatus: (text: string) => void): Promise<void> {
  const paths = cameraOriginalPaths(backup.root);
  const json = JSON.stringify(backup);
  try {
    let existing = "";
    try {
      existing = await readCameraFile(repl, paths.json);
    } catch {
      existing = "";
    }
    if (!existing.trim()) {
      if (backup.bootText.trim()) await writeCameraFile(repl, paths.boot, backup.bootText);
      if (backup.hadMain) await writeCameraFile(repl, paths.main, backup.mainText);
      await writeCameraFile(repl, paths.mark, backup.hash);
      await writeCameraFile(repl, paths.json, json);
    }
  } catch (error) {
    logBle(`camera original copy failed: ${error instanceof Error ? error.message : "write"}`);
  }
  try {
    await saveSharedBackup(CAMERA_ORIGINAL_EXPORT_NAME, JSON.stringify(backup, null, 2));
  } catch (error) {
    logBle(`Downloads backup copy failed: ${error instanceof Error ? error.message : "save"}`);
  }
  downloadText(CAMERA_ORIGINAL_EXPORT_NAME, JSON.stringify(backup, null, 2));
  onStatus("Original stock backup is kept on this phone, in Downloads, and on the camera.");
}

async function readCameraOriginal(repl: RawRepl, root: string): Promise<OriginalStockBackup | null> {
  const paths = cameraOriginalPaths(root);
  try {
    const json = await readCameraFile(repl, paths.json);
    const imported = importOriginalStockBackup(json);
    if (imported) return imported;
  } catch {
    // The camera may not have the JSON copy yet.
  }
  try {
    const mark = await readCameraFile(repl, paths.mark);
    const bootText = await readCameraFile(repl, paths.boot);
    let mainText = "";
    try {
      mainText = await readCameraFile(repl, paths.main);
    } catch {
      mainText = "";
    }
    return originalFromCameraCopies({ root, mark, bootText, mainText });
  } catch {
    return null;
  }
}

async function backupDiscoveredFiles(repl: RawRepl, onStatus: (text: string) => void): Promise<string> {
  const existing = readOriginalStockBackup();
  originalBackupSkipped = !!existing;
  if (existing) {
    backedUp = true;
    backupFiles = existing.files.map((file) => file.path);
    rememberCameraBackup(backupSummary(existing));
    rememberCameraRoot(existing.root);
    onStatus("Original stock backup already saved. Backup step skipped.");
    await persistOriginalBackup(repl, existing, onStatus);
    return backupSummary(existing);
  }

  const exported = await readSharedBackup(CAMERA_ORIGINAL_EXPORT_NAME);
  if (exported && importOriginalStockBackup(exported)) {
    const restored = readOriginalStockBackup();
    if (restored) {
      backedUp = true;
      rememberCameraBackup(backupSummary(restored));
      onStatus("Original stock backup restored from Downloads. Backup step skipped.");
      await persistOriginalBackup(repl, restored, onStatus);
      return backupSummary(restored);
    }
  }

  onStatus("Looking at the camera files…");
  const found = await discoverCamera(repl);
  const onCamera = await readCameraOriginal(repl, found.root);
  if (onCamera) {
    importOriginalStockBackup(JSON.stringify(onCamera));
    const restored = readOriginalStockBackup() || onCamera;
    backedUp = true;
    backupFiles = restored.files.map((file) => file.path);
    rememberCameraBackup(backupSummary(restored));
    rememberCameraRoot(found.root);
    onStatus("Original stock backup found on the camera. Backup step skipped.");
    await persistOriginalBackup(repl, restored, onStatus);
    return backupSummary(restored);
  }

  const files = await readExistingFiles(repl, found.paths);
  if (!files.length) {
    backedUp = false;
    backupFiles = [];
    throw new Error("Backup failed. No camera files could be read.");
  }
  const current = mainBackupText(files, found.root);
  if (current.trim()) {
    const again = await readCameraFile(repl, cameraFilePath(found.root, "main.py"));
    if (again !== current) {
      backedUp = false;
      throw new Error("Backup failed. The camera file changed while it was being read.");
    }
  }
  const boot = files.find((file) => file.path === cameraFilePath(found.root, "boot.py"))?.text ?? "";
  backupFiles = files.map((file) => file.path);
  saveDatedCameraBackup(files);

  let original;
  if (current.trim() && looksLikeBridgeMain(current)) {
    const known = knownStockBackupInput({ root: found.root, bootText: boot, mainText: current, files });
    if (known) {
      original = saveOriginalStockBackup(known);
      onStatus("No earlier original backup was found. Recorded the known stock state: boot.py present, no stock main.py. The bridge file was not saved as the original.");
    } else {
      const bundled = bundledOwnerOriginal(found.root);
      importOriginalStockBackup(JSON.stringify(bundled));
      original = { backup: readOriginalStockBackup() || bundled, wrote: true, reason: "Used the recorded owner stock state: boot.py present, no stock main.py." };
      onStatus("No phone backup was found. Using the recorded owner original: /flash had boot.py and no main.py. The bridge file was not saved as the original.");
    }
  } else {
    const stockMain = current.trim() && !looksLikeBridgeMain(current) ? current : null;
    original = saveOriginalStockBackup({
      root: found.root,
      files,
      mainText: stockMain,
      bootText: boot,
    });
  }
  const saved = backupSummary(original.backup);
  rememberCameraBackup(saved);
  rememberCameraRoot(found.root);
  backedUp = true;
  await persistOriginalBackup(repl, original.backup, onStatus);
  onStatus(`${original.reason} Backed up ${backupFiles.length} file${backupFiles.length === 1 ? "" : "s"}.`);
  return saved;
}

export async function backupCameraMain(onStatus: (text: string) => void, preferMock = false): Promise<string> {
  const active = await requireSession(onStatus, preferMock);
  if (!active.replReady) throw new Error("Backup stopped because the camera did not answer.");
  return backupDiscoveredFiles(active.repl, onStatus);
}

const CAMERA_HASH_FILES = ["bridge.py", "menu.py", "main.py", "safe_main.py", "rd_lcd.py", "rd_heap.py", "rd_uart.py", "rd_link.py", "rd_file.py", "rd_find.py", "rd_job.py", "rd_ai.py", "boot.py"];
const CAMERA_LED_NAME = "led.py";

async function readOptionalCameraFile(repl: RawRepl, path: string): Promise<string | null> {
  try {
    return await readCameraFile(repl, path);
  } catch {
    return null;
  }
}

async function keepCameraLedFile(repl: RawRepl, root: string, before: string | null): Promise<void> {
  const after = await readOptionalCameraFile(repl, cameraFilePath(root, CAMERA_LED_NAME));
  if (before !== after) {
    throw new Error("Install stopped. /flash/led.py changed. The CanMV LED file was left as it was found.");
  }
}

async function cameraFileHashesMatch(repl: RawRepl, root: string): Promise<boolean> {
  for (const name of CAMERA_HASH_FILES) {
    const expected = relocateCameraSource(await loadCameraText(`/camera/${name}`), root);
    try {
      await verifyCameraFile(repl, cameraFilePath(root, name), expected);
      await readBackCameraFile(repl, cameraFilePath(root, name), expected);
    } catch {
      return false;
    }
  }
  return true;
}

export interface InstalledCameraFiles {
  version: number;
  stampVersion: number;
  bridgeVersion: number;
  filesCurrent: boolean;
  detail: string;
}

async function readVersionStamp(repl: RawRepl, root: string): Promise<number> {
  try {
    const stamp = await readCameraFile(repl, cameraFilePath(root, "rd_version"));
    const version = Number(stamp.trim().split(/\s+/)[0] || 0);
    return Number.isFinite(version) ? version : 0;
  } catch {
    return 0;
  }
}

/** Read the version stamp, bridge.py, file hashes, and boot launcher back from the camera. */
export async function inspectInstalledCamera(onStatus: (text: string) => void, preferMock = false): Promise<InstalledCameraFiles> {
  const active = await requireSession(onStatus, preferMock);
  const found = await discoverCamera(active.repl);
  const root = found.root || rememberedCameraRoot() || "/flash";
  const stampVersion = await readVersionStamp(active.repl, root);
  let bridgeVersion = 0;
  try {
    bridgeVersion = await readBridgeVersion(active.repl, root);
  } catch {
    bridgeVersion = 0;
  }
  const versions = [stampVersion, bridgeVersion].filter((value) => value > 0);
  const version = versions.length ? Math.min(...versions) : 0;
  let bootText = "";
  try {
    bootText = await readCameraFile(active.repl, cameraFilePath(root, "boot.py"));
  } catch {
    bootText = "";
  }
  const { cameraBootNeedsHeal } = await import("./camera-boot");
  const hashesMatch = await cameraFileHashesMatch(active.repl, root);
  const bootCurrent = cameraBootStartsRobotDriver(bootText) && !cameraBootNeedsHeal(bootText, false);
  const filesCurrent = version >= CAMERA_BRIDGE_VERSION && stampVersion === bridgeVersion && hashesMatch && bootCurrent;
  noteCameraFile(cameraFilePath(root, "rd_version"), stampVersion ? `${stampVersion}\n` : "");
  noteCameraFile(cameraFilePath(root, "bridge.py"), bridgeVersion ? `BRIDGE_VERSION = ${bridgeVersion}\n` : "");
  onStatus(
    filesCurrent
      ? `Camera files read back as version ${version}.`
      : version
        ? `Camera files read back as version ${version}. Bundled version ${CAMERA_BRIDGE_VERSION} still needs installing.`
        : "This camera is still on the original software.",
  );
  logBle(`setup: file read-back stamp ${stampVersion || 0} bridge ${bridgeVersion || 0} hashes ${hashesMatch ? "match" : "differ"} boot ${bootCurrent ? "current" : "old"}`);
  return { version, stampVersion, bridgeVersion, filesCurrent, detail: root };
}

export async function readInstalledCameraVersion(onStatus: (text: string) => void, preferMock = false): Promise<number> {
  const inspected = await inspectInstalledCamera(onStatus, preferMock);
  return inspected.version;
}

/** Reset, read the files back again, and fail if the write did not stay on the camera. */
export async function confirmCameraFilesPersisted(onStatus: (text: string) => void, preferMock = false): Promise<number> {
  const before = await inspectInstalledCamera(onStatus, preferMock);
  if (!before.filesCurrent) {
    throw new Error(`Camera files read back as version ${before.version || 0}, not ${CAMERA_BRIDGE_VERSION}.`);
  }
  onStatus("Resetting the camera to read the files back from flash.");
  const active = await requireSession(onStatus, preferMock);
  try {
    await execRaw(active.repl, "import os\ntry:\n os.sync()\nexcept Exception:\n pass\nimport machine\nmachine.reset()", preferMock ? 1000 : 4000);
  } catch {
    // A full reset drops the serial port.
  }
  await disconnectCameraInstall(false);
  await sleep(preferMock ? 20 : CAMERA_RESET_WAIT_MS);
  await connectCameraInstall(onStatus, preferMock, !preferMock);
  const after = await inspectInstalledCamera(onStatus, preferMock);
  if (!after.filesCurrent) {
    throw new Error(`After reset the camera files read back as version ${after.version || 0}, not ${CAMERA_BRIDGE_VERSION}.`);
  }
  onStatus(`Camera files stayed at version ${after.version} after reset.`);
  return after.version;
}

let installWroteFiles = false;

export function cameraInstallWroteFiles(): boolean {
  return installWroteFiles;
}

export async function installCameraBridge(onStatus: (text: string) => void, preferMock = false): Promise<{ version: number; backup: string }> {
  installWroteFiles = false;
  const active = await requireSession(onStatus, preferMock);
  await ensureRawRepl(active.repl);
  const current = await backupDiscoveredFiles(active.repl, onStatus);
  const found = await discoverCamera(active.repl);
  const root = writableCameraRoot(found.listing, found.root || cameraRoot || rememberedCameraRoot() || "/flash");
  cameraRoot = root;
  rememberCameraRoot(root);
  const ledBefore = await readOptionalCameraFile(active.repl, cameraFilePath(root, CAMERA_LED_NAME));
  const mainPath = cameraFilePath(root, "main.py");
  let original = readOriginalStockBackup();
  if (!original) throw new Error("Install stopped. The original stock backup is missing.");
  const previousHash = original.hash;
  if (!original.bootText.trim()) {
    const liveBoot = await readCameraFile(active.repl, cameraFilePath(root, "boot.py"));
    original = completeOriginalBootBackup(liveBoot) || original;
    if (original.bootText.trim()) {
      try {
        await writeCameraFile(active.repl, cameraOriginalPaths(root).boot, original.bootText);
        await verifyCameraFile(active.repl, cameraOriginalPaths(root).boot, original.bootText);
        onStatus("Original boot.py saved and checked. It will not be replaced.");
      } catch (copyError) {
        logBle(`camera original copy failed: ${copyError instanceof Error ? copyError.message : "write"}`);
        onStatus("Original boot.py is kept in the phone backup.");
      }
    }
  }
  const paths = cameraOriginalPaths(root);
  try {
    const existing = await readCameraFile(active.repl, paths.mark);
    if (existing.trim() && existing.trim() !== original.hash && existing.trim() !== previousHash) {
      throw new Error("The camera already has a different original-stock mark. Install stopped so that mark is not overwritten.");
    }
    if (existing.trim() === previousHash && previousHash !== original.hash) {
      await writeCameraFile(active.repl, paths.mark, original.hash);
      await verifyCameraFile(active.repl, paths.mark, original.hash);
    }
  } catch (error) {
    if (error instanceof Error && /original-stock mark/.test(error.message)) throw error;
    // The phone backup is the original. A camera copy is optional when that name cannot be written.
    try {
      if (original.bootText) {
        await writeCameraFile(active.repl, paths.boot, original.bootText);
        await verifyCameraFile(active.repl, paths.boot, original.bootText);
      }
      if (original.hadMain) {
        await writeCameraFile(active.repl, paths.main, original.mainText);
        await verifyCameraFile(active.repl, paths.main, original.mainText);
      }
      await writeCameraFile(active.repl, paths.mark, original.hash);
      await verifyCameraFile(active.repl, paths.mark, original.hash);
    } catch (copyError) {
      logBle(`camera original copy failed: ${copyError instanceof Error ? copyError.message : "write"}`);
      onStatus("Original boot.py is kept in the phone backup.");
    }
  }
  if (original.hadMain && !looksLikeBridgeMain(original.mainText)) {
    onStatus("Original stock backup is already saved and will not be replaced.");
  }
  if (!original.bootText.trim() || !looksLikeStockBoot(original.bootText)) {
    throw new Error("Install stopped. The original boot.py was not backed up, so boot.py was not changed.");
  }
  const bootPath = cameraFilePath(root, "boot.py");
  let liveBoot = "";
  try {
    liveBoot = await readCameraFile(active.repl, bootPath);
  } catch {
    liveBoot = "";
  }
  const liveIsOriginal = liveBoot.trim() === original.bootText.trim();
  const liveIsInstalled = cameraBootKeepsStock(liveBoot, original.bootText) || cameraBootStartsRobotDriver(liveBoot) || liveBoot.includes("main.py");
  if (liveBoot && !liveIsOriginal && !liveIsInstalled) {
    throw new Error("Install stopped. The camera boot.py does not match the saved original.");
  }
  const phoneBackup = readOriginalStockBackup();
  if (!phoneBackup?.bootText.trim() || phoneBackup.bootText !== original.bootText) {
    throw new Error("Install stopped. The phone backup of the original boot.py is missing.");
  }
  const filesAlreadyMatch = await cameraFileHashesMatch(active.repl, root);
  const bootAlreadyStarts = cameraBootStartsRobotDriver(liveBoot);
  if (filesAlreadyMatch && bootAlreadyStarts) {
    onStatus("Camera files and the RobotDriver boot files already verify. Boot write skipped.");
  } else {
  onStatus("Original boot.py is backed up. Writing the camera update…");
  installWroteFiles = true;
  const bridge = relocateCameraSource(await loadCameraText("/camera/bridge.py"), root);
  const menu = relocateCameraSource(await loadCameraText("/camera/menu.py"), root);
  const find = relocateCameraSource(await loadCameraText("/camera/rd_find.py"), root);
  const job = relocateCameraSource(await loadCameraText("/camera/rd_job.py"), root);
  const ai = relocateCameraSource(await loadCameraText("/camera/rd_ai.py"), root);
  const heap = relocateCameraSource(await loadCameraText("/camera/rd_heap.py"), root);
  const uart = relocateCameraSource(await loadCameraText("/camera/rd_uart.py"), root);
  const link = relocateCameraSource(await loadCameraText("/camera/rd_link.py"), root);
  const file = relocateCameraSource(await loadCameraText("/camera/rd_file.py"), root);
  const lcd = relocateCameraSource(await loadCameraText("/camera/rd_lcd.py"), root);
  const safe = relocateCameraSource(await loadCameraText("/camera/safe_main.py"), root);
  const main = relocateCameraSource(await loadCameraText("/camera/main.py"), root);
  await writeCameraFile(active.repl, cameraFilePath(root, "bridge.py"), bridge, true, (done, total) => {
    onStatus(`Writing camera software, part ${done} of ${total}…`);
  });
  await verifyCameraFile(active.repl, cameraFilePath(root, "bridge.py"), bridge);
  onStatus("Camera software matched. Writing the heap log…");
  await writeCameraFile(active.repl, cameraFilePath(root, "rd_heap.py"), heap, true, (done, total) => {
    onStatus(`Writing the camera heap log, part ${done} of ${total}…`);
  });
  await verifyCameraFile(active.repl, cameraFilePath(root, "rd_heap.py"), heap);
  await writeCameraFile(active.repl, cameraFilePath(root, "rd_uart.py"), uart, true, (done, total) => {
    onStatus(`Writing the camera serial buffer, part ${done} of ${total}…`);
  });
  await verifyCameraFile(active.repl, cameraFilePath(root, "rd_uart.py"), uart);
  await writeCameraFile(active.repl, cameraFilePath(root, "rd_link.py"), link, true, (done, total) => {
    onStatus(`Writing the camera link check, part ${done} of ${total}…`);
  });
  await verifyCameraFile(active.repl, cameraFilePath(root, "rd_link.py"), link);
  await writeCameraFile(active.repl, cameraFilePath(root, "rd_file.py"), file, true, (done, total) => {
    onStatus(`Writing the camera file relay, part ${done} of ${total}…`);
  });
  await verifyCameraFile(active.repl, cameraFilePath(root, "rd_file.py"), file);
  onStatus("Writing the screen…");
  await writeCameraFile(active.repl, cameraFilePath(root, "menu.py"), menu, true, (done, total) => {
    onStatus(`Writing the camera screen, part ${done} of ${total}…`);
  });
  await verifyCameraFile(active.repl, cameraFilePath(root, "menu.py"), menu);
  onStatus("Writing the camera find and job modules…");
  await writeCameraFile(active.repl, cameraFilePath(root, "rd_find.py"), find, true, (done, total) => {
    onStatus(`Writing the camera find module, part ${done} of ${total}…`);
  });
  await verifyCameraFile(active.repl, cameraFilePath(root, "rd_find.py"), find);
  await writeCameraFile(active.repl, cameraFilePath(root, "rd_job.py"), job, true, (done, total) => {
    onStatus(`Writing the camera job module, part ${done} of ${total}…`);
  });
  await verifyCameraFile(active.repl, cameraFilePath(root, "rd_job.py"), job);
  await writeCameraFile(active.repl, cameraFilePath(root, "rd_ai.py"), ai, true, (done, total) => {
    onStatus(`Writing the camera AI module, part ${done} of ${total}…`);
  });
  await verifyCameraFile(active.repl, cameraFilePath(root, "rd_ai.py"), ai);
  onStatus("Writing the camera screen helpers…");
  await writeCameraFile(active.repl, cameraFilePath(root, "rd_lcd.py"), lcd, true, (done, total) => {
    onStatus(`Writing the camera LCD helper, part ${done} of ${total}…`);
  });
  await verifyCameraFile(active.repl, cameraFilePath(root, "rd_lcd.py"), lcd);
  await writeCameraFile(active.repl, cameraFilePath(root, "safe_main.py"), safe, true, (done, total) => {
    onStatus(`Writing the camera safe mode, part ${done} of ${total}…`);
  });
  await verifyCameraFile(active.repl, cameraFilePath(root, "safe_main.py"), safe);
  onStatus("Writing the camera starter…");
  await writeCameraFile(active.repl, mainPath, main, true, (done, total) => {
    onStatus(`Writing the camera starter, part ${done} of ${total}…`);
  });
  await verifyCameraFile(active.repl, mainPath, main);
  const powerBoot = relocateCameraSource(await loadCameraText("/camera/boot.py"), root);
  onStatus("Writing the RobotDriver power-up boot. The original boot.py stays in the phone backup.");
  await writeBootKeepingCameraBootable(active.repl, root, bootPath, powerBoot, phoneBackup.bootText, onStatus);
  await removeCameraFile(active.repl, cameraFilePath(root, CAMERA_HUENIT_BOOT_NAME));
  await removeCameraFile(active.repl, cameraFilePath(root, "rd_huenit_once"));
  await removeCameraFile(active.repl, cameraFilePath(root, "rd_session_stock"));
  }
  const writtenBoot = await readCameraFile(active.repl, bootPath);
  const expectedBoot = relocateCameraSource(await loadCameraText("/camera/boot.py"), root);
  if (!cameraBootStartsRobotDriver(writtenBoot) || writtenBoot.trim() !== expectedBoot.trim()) {
    await writeCameraFile(active.repl, bootPath, expectedBoot, true);
    const again = await readCameraFile(active.repl, bootPath);
    if (!cameraBootStartsRobotDriver(again)) {
      throw new Error("Install stopped. The RobotDriver boot.py was not written.");
    }
  }
  const version = await readBridgeVersion(active.repl, root);
  if (!version) throw new Error("The camera did not report a bridge version after the write.");
  if (version < CAMERA_BRIDGE_VERSION) {
    throw new Error(`The camera bridge file read back as version ${version}, not ${CAMERA_BRIDGE_VERSION}.`);
  }
  if (!(await cameraFileHashesMatch(active.repl, root))) {
    throw new Error("Camera files did not match after writing. The version stamp was not updated.");
  }
  await healCameraBootLauncher(onStatus);
  await removeCameraFile(active.repl, cameraFilePath(root, "rd_auto_pending"));
  await removeCameraFile(active.repl, cameraFilePath(root, CAMERA_HUENIT_BOOT_NAME));
  await keepCameraLedFile(active.repl, root, ledBefore);
  await writeCameraFile(active.repl, cameraFilePath(root, "rd_version"), `${CAMERA_BRIDGE_VERSION}\n`, true);
  await verifyCameraFile(active.repl, cameraFilePath(root, "rd_version"), `${CAMERA_BRIDGE_VERSION}\n`);
  const checked = await inspectInstalledCamera(onStatus, preferMock);
  if (!checked.filesCurrent) {
    throw new Error(`Camera files read back as version ${checked.version || 0}, not ${CAMERA_BRIDGE_VERSION}.`);
  }
  onStatus(`Camera update installed. Version ${checked.version}. CanMV starts RobotDriver from boot.py on the next boot. /flash/led.py was left unchanged.`);
  return { version: checked.version, backup: current };
}

async function readLiveBoot(repl: RawRepl, bootPath: string): Promise<string> {
  try {
    return await readCameraFile(repl, bootPath);
  } catch {
    return "";
  }
}

/** True when the camera still has a boot.py that MaixPy can run. */
export async function cameraBootStillStarts(onStatus: (text: string) => void, preferMock = false): Promise<boolean> {
  try {
    const active = await requireSession(onStatus, preferMock);
    const found = await discoverCamera(active.repl);
    const root = writableCameraRoot(found.listing, found.root || cameraRoot || rememberedCameraRoot() || "/flash");
    const boot = await readLiveBoot(active.repl, cameraFilePath(root, "boot.py"));
    return cameraBootCanStart(boot);
  } catch {
    return false;
  }
}

/**
 * Write boot.py on the discovered root. A staging name is not used: install and
 * restore both failed on that shared first open. If the live boot.py can still
 * start the camera, leave it and report the path that failed.
 */
async function writeBootKeepingCameraBootable(
  repl: RawRepl,
  root: string,
  bootPath: string,
  nextBoot: string,
  originalBoot: string,
  onStatus: (text: string) => void,
): Promise<void> {
  const phoneBoot = readOriginalStockBackup()?.bootText || originalBoot;
  try {
    const listed = await listCameraNames(repl, root);
    onStatus(`Camera root ${root} lists ${listed ? listed.join(", ") || "no files" : "missing"}.`);
    await writeCameraFile(repl, bootPath, nextBoot, true, (done, total) => {
      onStatus(`Writing the RobotDriver boot, part ${done} of ${total}…`);
    });
    await verifyCameraFile(repl, bootPath, nextBoot);
  } catch (error) {
    const message = error instanceof Error ? error.message : "boot write failed";
    const live = await readLiveBoot(repl, bootPath);
    const saved = readOriginalStockBackup();
    if (saved?.bootText.trim() && saved.bootText === phoneBoot) {
      onStatus("The phone backup still has the original boot.py.");
    }
    if (cameraBootCanStart(live)) {
      onStatus(`The boot write failed at ${bootPath}. ${message} The camera boot.py was left unchanged.`);
      throw new Error(`The boot write failed at ${bootPath}. ${message} The camera boot.py was left unchanged.`);
    }
    onStatus(saved?.bootText.trim()
      ? `The boot write failed at ${bootPath}. ${message} The original boot.py is still in the phone backup.`
      : `The boot write failed at ${bootPath}. ${message} The original boot.py could not be confirmed.`);
    throw new Error(message.includes(bootPath) ? message : `${bootPath}: ${message}`);
  }
  await removeCameraFile(repl, cameraFilePath(root, "rdboot.py"));
  await removeCameraFile(repl, cameraFilePath(root, "boot.py.rdnew"));
}

/** Write the RobotDriver power-up boot if it is missing, and clear a stale auto-start flag. */
export async function healCameraBootLauncher(onStatus: (text: string) => void): Promise<void> {
  if (!session?.replReady) return;
  const root = rememberedCameraRoot() || "/flash";
  const bootPath = cameraFilePath(root, "boot.py");
  let bootText = "";
  try {
    bootText = await readCameraFile(session.repl, bootPath);
  } catch {
    bootText = "";
  }
  let pending = false;
  try {
    const names = await listCameraNames(session.repl, root);
    pending = !!names?.includes("rd_auto_pending");
  } catch {
    pending = false;
  }
  const { cameraBootNeedsHeal } = await import("./camera-boot");
  const original = readOriginalStockBackup();
  if (!cameraBootNeedsHeal(bootText, pending)) {
    await removeCameraFile(session.repl, cameraFilePath(root, CAMERA_HUENIT_BOOT_NAME));
    onStatus("RobotDriver boot.py is on the camera. CanMV starts RobotDriver on a normal boot.");
    return;
  }
  if (!original?.bootText.trim()) {
    onStatus("The original boot.py backup is missing, so the power-up boot was left unchanged.");
    return;
  }
  const powerBoot = relocateCameraSource(await loadCameraText("/camera/boot.py"), root);
  onStatus("Writing the RobotDriver power-up boot. The original boot.py stays in the phone backup.");
  await writeBootKeepingCameraBootable(session.repl, root, bootPath, powerBoot, original.bootText, onStatus);
  await removeCameraFile(session.repl, cameraFilePath(root, CAMERA_HUENIT_BOOT_NAME));
  await removeCameraFile(session.repl, cameraFilePath(root, "rd_auto_pending"));
  onStatus("Cleared the stale camera auto-start flag.");
}

export async function restoreCameraBridge(onStatus: (text: string) => void, preferMock = false): Promise<void> {
  const active = await requireSession(onStatus, preferMock);
  onStatus("Looking for the saved camera backup…");
  const found = await discoverCamera(active.repl);
  const root = writableCameraRoot(found.listing, found.root || rememberedCameraRoot() || "/flash");
  cameraRoot = root;
  rememberCameraRoot(root);
  let original = readOriginalStockBackup();
  if (!original) {
    original = await readCameraOriginal(active.repl, root);
    if (original) {
      importOriginalStockBackup(JSON.stringify(original));
      onStatus("Original stock backup recovered from the camera.");
    }
  }
  if (!original?.bootText.trim()) {
    throw new Error("Restore stopped. No saved original boot.py was found, so the camera was left unchanged.");
  }
  const plan = restorePlan(original);
  onStatus("Restoring the original stock camera files…");
  if (!plan.writeBoot) {
    throw new Error("Restore stopped. The saved original boot.py is missing, so boot.py was left unchanged.");
  }
  await writeBootKeepingCameraBootable(active.repl, root, cameraFilePath(root, "boot.py"), plan.writeBoot, plan.writeBoot, onStatus);
  if (plan.removeMain) {
    await removeCameraFile(active.repl, cameraFilePath(root, "main.py"));
  } else if (plan.writeMain) {
    await writeCameraFile(active.repl, cameraFilePath(root, "main.py"), plan.writeMain, true, (done, total) => {
      onStatus(`Restoring camera software, part ${done} of ${total}…`);
    });
    await verifyCameraFile(active.repl, cameraFilePath(root, "main.py"), plan.writeMain);
  }
  for (const name of [...plan.removeBridgeFiles, CAMERA_HUENIT_BOOT_NAME, "rd_auto_pending", "rd_session_stock", "rd_huenit_once", "boot.py.rdnew", "rdboot.py"]) {
    await removeCameraFile(active.repl, cameraFilePath(root, name));
  }
  await disconnectCameraInstall();
  onStatus("Original camera software restored, including boot.py. Unplug the camera, wait 5 seconds, and connect it again so the stock software starts.");
}

export async function checkCameraBridgeVersion(onStatus: (text: string) => void, preferMock = false): Promise<number> {
  const active = await requireSession(onStatus, preferMock);
  const found = await discoverCamera(active.repl);
  let bridge = "";
  try {
    bridge = await readCameraFile(active.repl, cameraFilePath(found.root, "bridge.py"));
  } catch {
    throw new Error("No camera bridge is installed on this camera.");
  }
  const version = Number(bridge.match(/BRIDGE_VERSION\s*=\s*(\d+)/)?.[1] || 0);
  if (!version) throw new Error("No camera bridge is installed on this camera.");
  const reported = await readBridgeVersion(active.repl, found.root);
  if (reported !== version) throw new Error("The camera bridge file and the version reply did not match.");
  onStatus(`Camera software version ${version}.`);
  return version;
}

export async function downloadBridgeZip(): Promise<void> {
  const files = await Promise.all(
    ["bridge.py", "menu.py", "rd_heap.py", "rd_uart.py", "rd_link.py", "rd_file.py", "rd_find.py", "rd_job.py", "rd_ai.py", "rd_lcd.py", "rd_boot_append.py", "main.py", "safe_main.py", "boot.py", "stock-main.py", "README.md"].map(async (name) => ({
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

export async function captureCameraTestPicture(onStatus: (text: string) => void, preferMock = false): Promise<Uint8Array> {
  let last = "The test picture did not arrive.";
  for (let attempt = 1; attempt <= 3; attempt++) {
    onStatus(attempt === 1 ? "Taking a test picture…" : `Trying the test picture again (${attempt} of 3)…`);
    try {
      if (attempt > 1) {
        try {
          const active = await requireSession(onStatus, preferMock);
          await execRaw(active.repl, "import machine\nmachine.reset()", preferMock ? 1000 : 4000);
        } catch {
          // A reset often drops the USB reply. The next attempt opens the camera again.
        }
        await disconnectCameraInstall();
        await sleep(preferMock ? 20 : CAMERA_RESET_WAIT_MS);
      }
      const active = await requireSession(onStatus, preferMock);
      const text = await execRaw(active.repl, cameraSnapshotScript(), preferMock ? 8000 : 30000);
      return parseCameraSnapshot(text);
    } catch (error) {
      last = error instanceof Error ? error.message : last;
      try {
        await disconnectCameraInstall();
      } catch {
        // The next attempt opens the camera again.
      }
    }
  }
  throw new Error(`${last} ${CAMERA_START_SCRIPT} ${CAMERA_RESET_STANDBY}`);
}

/** Start main.py from the raw REPL, the same way the boot launcher hands off to firmware. */
export async function relaunchCameraScript(onStatus: (text: string) => void, preferMock = false): Promise<void> {
  const active = await requireSession(onStatus, preferMock);
  onStatus("Starting main.py from the phone over the camera USB cable.");
  logBle("setup: starting main.py from the camera USB REPL");
  try {
    await execRaw(active.repl, "import gc\ngc.collect()\nf=open('/flash/main.py')\ns=f.read()\nf.close()\nexec(s)", preferMock ? 1000 : 4000);
  } catch {
    // main.py stays in the bridge loop, so the REPL call does not return.
  }
  await disconnectCameraInstall(false);
}

export async function startCameraSoftware(onStatus: (text: string) => void, preferMock = false): Promise<void> {
  onStatus("Starting RobotDriver. CanMV also starts it from boot.py on a normal boot.");
  await relaunchCameraScript(onStatus, preferMock);
}

/** Files for an arm-relay update. The phone backup keeps the original boot.py. */
export async function cameraArmInstallPayload(): Promise<Array<{ name: string; text: string }>> {
  const original = readOriginalStockBackup();
  if (!original?.bootText.trim()) {
    throw new Error("Save the original camera backup on this phone before an arm update.");
  }
  const root = original.root || rememberedCameraRoot() || "/flash";
  const names = ["rd_file.py", "bridge.py", "menu.py", "rd_heap.py", "rd_uart.py", "rd_link.py", "rd_find.py", "rd_job.py", "rd_ai.py", "rd_lcd.py", "safe_main.py", "main.py", "boot.py"];
  const files: Array<{ name: string; text: string }> = [];
  for (const name of names) {
    files.push({ name, text: relocateCameraSource(await loadCameraText(`/camera/${name}`), root) });
  }
  files.push({ name: "rd_version", text: `${CAMERA_BRIDGE_VERSION}\n` });
  return files;
}

export async function writeCameraModelFile(text: string, onStatus: (text: string) => void, preferMock = false): Promise<void> {
  if (!cameraBackupReady()) throw new Error("Save a camera backup before sending a model to the camera.");
  const active = await requireSession(onStatus, preferMock);
  const root = cameraRoot || rememberedCameraRoot() || "/flash";
  const path = cameraFilePath(root, "rd_model.json");
  onStatus("Sending the saved model to the camera…");
  await writeCameraFile(active.repl, path, text);
  await verifyCameraFile(active.repl, path, text);
  onStatus("Model saved on the camera.");
}
