import { BluetoothSerialPort, bluetoothSupported, rememberedBleDevice, scanBluetoothDevice } from "./lib/bluetooth";
import { applyHomography, fitHomography, invertHomography, mapPolygon, type CalibrationPair, type Homography } from "./lib/calibration";
import {
  CAMERA_PING_COMMAND,
  CAMERA_SNAP_COMMAND,
  emptyAssembly,
  finishCameraImage,
  ingestCameraLine,
} from "./lib/camera-bridge";
import { installCameraBridge } from "./lib/camera-install";
import { CameraSerialLink } from "./lib/camera-port";
import { detectWorkpieceBorder, type Point2 } from "./lib/contour";
import { fitDesignToCorners } from "./lib/corners";
import { circleOutline, qrRaster, rectangleBorder, textDesign, triangleOutline } from "./lib/designs";
import { estimateJobSeconds, formatDuration } from "./lib/estimate";
import { ensureFilledFonts, renderFilledText, type FilledFontId } from "./lib/filled-font";
import { focusForThickness } from "./lib/focus";
import { fileContainsG28, parseGcode, type GcodeCommand } from "./lib/gcode";
import { deleteCustomPreset, deleteJob, listCustomPresets, listJobs, newJobId, saveCustomPreset, saveJob, type JobRecord } from "./lib/history";
import { frameGcode, polylinesToGcode, rasterToGcode, svgToPolylines, type Polyline } from "./lib/image-gcode";
import {
  applyLaserCommand,
  emptyLaser,
  fileUsesLaser,
  laserOffCommands,
  laserOnCommand,
  LASER_ARM_COMMAND,
  LASER_GUIDE_COMMAND,
  rewriteLaserGcode,
  setLaserDialect,
  type LaserDialect,
  type PowerScale,
} from "./lib/laser";
import { fitDesignToShape } from "./lib/lineup";
import { BUILTIN_PRESETS, CLEAR_ACRYLIC_NOTE, clampPreset, findPreset, newPresetId, type MaterialPreset } from "./lib/materials";
import { MockArmPort } from "./lib/mock-arm";
import { countPasses } from "./lib/multipass";
import { designPointToArm, fitPlacementInside, placementCorners, snapRotation, type JobPlacement } from "./lib/placement";
import {
  CMD_ENABLE_BLUETOOTH,
  CMD_HALT,
  CMD_MOTORS_OFF,
  CMD_MOTORS_ON,
  CMD_QUERY_MODULE,
  CMD_QUERY_POSE,
  CMD_QUICKSTOP,
  formatPose,
  homeCommands,
  HUENIT_BAUD_CHOICES,
  HUENIT_BAUD_DEFAULT,
  jogCommands,
  timeoutForCommand,
  type Pose,
} from "./lib/protocol";
import { rememberUsb, rememberedUsb } from "./lib/reconnect";
import { applySkew, rewriteMotionWithSkew, type ReferenceMark, type SkewCalibration } from "./lib/reference";
import { GcodeSession } from "./lib/session";
import { detectWorkpieceShape, mapShape, type CenterMode, type ShapeDetection } from "./lib/shape";
import { GcodeStreamer } from "./lib/streamer";
import { testGridGcode, testGridSizeMm } from "./lib/test-grid";
import { pointAlong, simulatePath, type SimulatedPath } from "./lib/toolpath";
import { traceOutline } from "./lib/trace";
import { LaserWatchdog } from "./lib/watchdog";
import { previouslyGrantedPorts, requestArmPort, serialSupported, WebSerialPort } from "./lib/web-serial";
import { ArmScene } from "./sim/scene";

const $ = <T extends HTMLElement>(id: string): T => {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing #${id}`);
  return node as T;
};

const baudSelect = $<HTMLSelectElement>("baud");
for (const baud of HUENIT_BAUD_CHOICES) {
  const option = document.createElement("option");
  option.value = String(baud);
  option.textContent = String(baud);
  if (baud === HUENIT_BAUD_DEFAULT) option.selected = true;
  baudSelect.append(option);
}

if (!serialSupported() && !bluetoothSupported()) $("unsupported").classList.remove("hidden");

const WATCHDOG_MS = 8000;
const REFERENCE_KEY = "huenit-reference";
const SKEW_KEY = "huenit-skew";

const session = new GcodeSession({
  onLog: (entry) => logLine(`${entry.kind === "tx" ? ">" : entry.kind === "rx" ? "<" : "!"} ${entry.text}`),
  onPose: (pose) => {
    currentPose = pose;
    $("pose").textContent = formatPose(pose);
    scene?.setPose(pose, laser.on, laser.power);
  },
  onClosed: (reason) => {
    watchdog.stop();
    laser = emptyLaser();
    $("laser-state").textContent = "Laser off";
    $("disconnect").setAttribute("disabled", "true");
    setLink(reason ? `Disconnected: ${reason}. Laser should be off; reconnecting if this was a dropout.` : "Disconnected");
    if (!intentionalClose) void autoReconnect(reason);
  },
});

let jobSeconds = 0;
let jobStartedAt = 0;

const streamer = new GcodeStreamer(session, (progress) => {
  const pct = progress.total ? Math.round((progress.sent / progress.total) * 100) : 0;
  $("bar").style.width = `${pct}%`;
  $("progress-text").textContent = `${progress.message} · ${progress.sent}/${progress.total}`;
  if (progress.current) {
    laser = applyLaserCommand(laser, progress.current.command, currentScale());
    $("laser-state").textContent = laser.on ? `Laser on · ${Math.round(laser.power * 100)}%` : "Laser off";
    watchdog.setLaser(laser.on);
    watchdog.kick();
  }
  if (jobSeconds > 0 && progress.total > 0) {
    const left = jobSeconds * (1 - progress.sent / progress.total);
    $("time-left").textContent = progress.status === "running" || progress.status === "paused"
      ? `About ${formatDuration(left)} remaining`
      : "";
  }
});

const watchdog = new LaserWatchdog(WATCHDOG_MS, () => {
  logLine("! Laser watchdog: no acknowledged motion, turning the laser off");
  void emergencyStop();
});

let commands: GcodeCommand[] = [];
let gcodeText = "";
let sourceName = "untitled";
let sourceKind: JobRecord["sourceKind"] = "gcode";
let sourceText = "";
let currentPose: Pose = { x: 0, y: 180, z: 0 };
let laser = emptyLaser();
let scene: ArmScene | null = null;
let path: SimulatedPath | null = null;
let previewT = 0;
let previewPlaying = false;
let customPresets: MaterialPreset[] = [];
let selectedPresetId = "softwood";
let designImage: ImageData | { data: Uint8ClampedArray; width: number; height: number } | null = null;
let designLines: { lines: Polyline[]; width: number; height: number } | null = null;
let viewImage: ImageData | null = null;
let borderPixels: Point2[] = [];
let detectedShape: ShapeDetection | null = null;
let homography: Homography | null = null;
let calibration: CalibrationPair[] = [];
let pendingPixel: Point2 | null = null;
let capturePose: Pose | null = null;
let placement: JobPlacement = { centerX: 0, centerY: 200, widthMm: 40, heightMm: 40, rotationDeg: 0 };
let cameraLink: CameraSerialLink | null = null;
let webcamStream: MediaStream | null = null;
let dragStart: { x: number; y: number; cx: number; cy: number } | null = null;
let taughtCorners: Point2[] = [];
let reference: ReferenceMark | null = loadJson<ReferenceMark>(REFERENCE_KEY);
let skew: SkewCalibration | null = loadJson<SkewCalibration>(SKEW_KEY);
let sessionBurnConfirmed = false;
let intentionalClose = false;
let lastLink: "usb" | "ble" | "mock" | null = null;
let reconnecting = false;
let blePort: BluetoothSerialPort | null = null;

const view = $<HTMLCanvasElement>("view");
const viewCtx = view.getContext("2d")!;

function currentScale(): PowerScale {
  return $<HTMLSelectElement>("scale").value as PowerScale;
}

function currentDialect(): LaserDialect {
  return $<HTMLSelectElement>("dialect").value as LaserDialect;
}

const consoleLines: string[] = [];

function logLine(text: string): void {
  consoleLines.push(text);
  if (consoleLines.length > 200) consoleLines.splice(0, consoleLines.length - 200);
  const box = $("console");
  box.textContent = consoleLines.join("\n");
  box.scrollTop = box.scrollHeight;
}

function setLink(text: string): void {
  $("link-status").textContent = text;
}

function num(id: string): number {
  return Number($<HTMLInputElement>(id).value);
}

function loadJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function saveJson(key: string, value: unknown): void {
  localStorage.setItem(key, JSON.stringify(value));
}

function placementFromInputs(): JobPlacement {
  placement = {
    centerX: num("place-x"),
    centerY: num("place-y"),
    widthMm: Math.max(1, num("place-w")),
    heightMm: Math.max(1, num("place-h")),
    rotationDeg: snapRotation(num("place-r"), $<HTMLInputElement>("snap-rot").checked),
  };
  $<HTMLInputElement>("place-r").value = String(placement.rotationDeg);
  return placement;
}

function writePlacement(next: JobPlacement): void {
  placement = next;
  $<HTMLInputElement>("place-x").value = next.centerX.toFixed(1);
  $<HTMLInputElement>("place-y").value = next.centerY.toFixed(1);
  $<HTMLInputElement>("place-w").value = next.widthMm.toFixed(1);
  $<HTMLInputElement>("place-h").value = next.heightMm.toFixed(1);
  $<HTMLInputElement>("place-r").value = String(Math.round(next.rotationDeg));
  drawView();
}

function designSize(): { width: number; height: number } {
  if (designLines) return { width: designLines.width, height: designLines.height };
  if (designImage) return { width: designImage.width, height: designImage.height };
  return { width: placement.widthMm || 40, height: placement.heightMm || 40 };
}

async function confirmAction(text: string): Promise<boolean> {
  const dialog = $<HTMLDialogElement>("confirm");
  $("confirm-text").textContent = text;
  dialog.showModal();
  const value = await new Promise<string>((resolve) => {
    dialog.addEventListener("close", () => resolve(dialog.returnValue), { once: true });
  });
  return value === "ok";
}

async function sendLines(lines: string[]): Promise<void> {
  for (const line of lines) await session.command(line, timeoutForCommand(line));
}

async function laserOff(reason: string): Promise<void> {
  watchdog.stop();
  laser = emptyLaser();
  $("laser-state").textContent = "Laser off";
  if (!session.isOpen) return;
  try {
    for (const command of laserOffCommands()) await session.command(command, 5000);
  } catch {
    logLine(`! Laser off failed after ${reason}`);
  }
}

async function connectPort(
  port: WebSerialPort | MockArmPort | BluetoothSerialPort,
  label: string,
  kind: "usb" | "ble" | "mock",
): Promise<void> {
  intentionalClose = false;
  if ("open" in port) await port.open();
  await session.attach(port);
  lastLink = kind;
  $("disconnect").removeAttribute("disabled");
  setLink(label);
  try {
    const handshake = ["G21", "G90", "M115", CMD_QUERY_POSE];
    if (kind === "ble" || kind === "usb") handshake.splice(2, 0, CMD_ENABLE_BLUETOOTH);
    await sendLines(handshake);
  } catch (error) {
    logLine(`! ${error instanceof Error ? error.message : "Handshake failed"}`);
  }
}

async function autoReconnect(reason?: string): Promise<void> {
  if (reconnecting || intentionalClose || lastLink === "mock" || !lastLink) return;
  reconnecting = true;
  for (let attempt = 1; attempt <= 3; attempt++) {
    setLink(`Link dropped${reason ? `: ${reason}` : ""}. Reconnecting (${attempt}/3)…`);
    await new Promise((resolve) => setTimeout(resolve, 700 * attempt));
    try {
      if (lastLink === "ble") {
        const port = new BluetoothSerialPort();
        const name = await port.reconnectRemembered();
        if (!name) continue;
        blePort = port;
        await connectPort(port, `Bluetooth reconnected: ${name}`, "ble");
        await laserOff("reconnect");
        reconnecting = false;
        return;
      }
      if (lastLink === "usb") {
        const ports = await previouslyGrantedPorts();
        const serialPort = ports[0];
        if (!serialPort) continue;
        const baud = rememberedUsb()?.baud ?? Number(baudSelect.value);
        await connectPort(new WebSerialPort(serialPort, baud), `USB reconnected at ${baud} baud`, "usb");
        await laserOff("reconnect");
        reconnecting = false;
        return;
      }
    } catch (error) {
      logLine(`! Reconnect failed: ${error instanceof Error ? error.message : "unknown"}`);
    }
  }
  reconnecting = false;
  setLink("Disconnected. Laser off could not be confirmed after the dropout. Reconnect and check the arm.");
}

$("connect").addEventListener("click", () => {
  void (async () => {
    try {
      const serialPort = await requestArmPort($<HTMLInputElement>("show-all-ports").checked);
      const baud = Number(baudSelect.value);
      rememberUsb(baud);
      await connectPort(new WebSerialPort(serialPort, baud), `USB serial at ${baud} baud`, "usb");
    } catch (error) {
      setLink(error instanceof Error ? error.message : "Could not open the serial port");
    }
  })();
});

$("reconnect-usb").addEventListener("click", () => {
  void (async () => {
    try {
      const ports = await previouslyGrantedPorts();
      const serialPort = ports[0];
      if (!serialPort) {
        setLink("No remembered USB port yet. Connect USB once and allow the port.");
        return;
      }
      const baud = rememberedUsb()?.baud ?? Number(baudSelect.value);
      baudSelect.value = String(baud);
      await connectPort(new WebSerialPort(serialPort, baud), `USB serial at ${baud} baud`, "usb");
    } catch (error) {
      setLink(error instanceof Error ? error.message : "USB reconnect failed");
    }
  })();
});

$("mock").addEventListener("click", () => {
  void connectPort(new MockArmPort(), "Mock arm connected", "mock");
});

$("bluetooth").addEventListener("click", () => {
  void (async () => {
    if (!bluetoothSupported()) {
      setLink("This browser does not support Web Bluetooth. Use Chrome on Android or desktop Chrome/Edge.");
      return;
    }
    try {
      const port = new BluetoothSerialPort();
      const name = await port.connect();
      blePort = port;
      await connectPort(port, `Bluetooth: ${name}`, "ble");
    } catch (error) {
      setLink(error instanceof Error ? error.message : "Bluetooth connection failed");
    }
  })();
});

$("reconnect-ble").addEventListener("click", () => {
  void (async () => {
    if (!bluetoothSupported()) {
      setLink("This browser does not support Web Bluetooth.");
      return;
    }
    try {
      const port = new BluetoothSerialPort();
      const name = await port.reconnectRemembered();
      if (!name) {
        const remembered = rememberedBleDevice();
        setLink(
          remembered
            ? `Remembered ${remembered.name}, but the browser has not granted it again. Press Connect Bluetooth.`
            : "No remembered Bluetooth arm yet. Connect once first.",
        );
        return;
      }
      blePort = port;
      await connectPort(port, `Bluetooth: ${name}`, "ble");
    } catch (error) {
      setLink(error instanceof Error ? error.message : "Bluetooth reconnect failed");
    }
  })();
});

$("ble-scan").addEventListener("click", () => {
  void (async () => {
    try {
      const result = await scanBluetoothDevice();
      $("ble-scan-out").textContent = `${result.name}\n${result.rows
        .map((row) => `${row.service}  ${row.characteristic}  ${row.properties}`)
        .join("\n")}`;
    } catch (error) {
      $("ble-scan-out").textContent = error instanceof Error ? error.message : "Bluetooth scan failed";
    }
  })();
});

$("disconnect").addEventListener("click", () => {
  void (async () => {
    intentionalClose = true;
    streamer.stop();
    await laserOff("disconnect");
    await session.detach();
    setLink("Not connected");
    $("disconnect").setAttribute("disabled", "true");
  })();
});

async function emergencyStop(): Promise<void> {
  streamer.stop();
  session.abortWait("Stopped");
  watchdog.stop();
  if (!session.isOpen) {
    laser = emptyLaser();
    $("laser-state").textContent = "Laser off";
    return;
  }
  try {
    for (const command of laserOffCommands()) await session.command(command, 3000);
    await session.command(CMD_QUICKSTOP, 3000);
  } catch {
    try {
      await session.command(CMD_HALT, 3000);
    } catch {
      logLine("! Stop command was not acknowledged");
    }
  }
  laser = emptyLaser();
  $("laser-state").textContent = "Laser off";
}

$("estop").addEventListener("click", () => void emergencyStop());
$("stop").addEventListener("click", () => void emergencyStop());

function updateEstimate(): void {
  if (!commands.length) {
    $("time-estimate").textContent = "Job time appears after G-code is generated.";
    $("run-meta").textContent = "Drop a G-code file here.";
    return;
  }
  const estimate = estimateJobSeconds(commands);
  jobSeconds = estimate.seconds;
  const passes = countPasses(gcodeText);
  const text = `About ${formatDuration(estimate.seconds)} · ${estimate.moves} moves · ${passes} pass${passes === 1 ? "" : "es"}`;
  $("time-estimate").textContent = text;
  $("run-meta").textContent = `${sourceName}: ${commands.length} commands. ${text}.`;
}

function loadGcode(text: string, name: string): void {
  const rewritten = rewriteLaserGcode(text, num("power") || 70);
  const parsed = parseGcode(rewritten);
  commands = parsed.commands;
  gcodeText = rewritten;
  sourceName = name;
  sourceText = rewritten;
  $("file-meta").textContent = `${name}: ${parsed.commands.length} commands, ${parsed.sourceLineCount} lines, ${parsed.skippedLineCount} skipped.`;
  if (parsed.warnings.length) $("file-meta").textContent += ` ${parsed.warnings.join(" ")}`;
  $("preview-code").textContent = parsed.commands.slice(0, 40).map((item) => item.command).join("\n");
  updateEstimate();
  refreshPreview();
}

function setDesignImage(image: { data: Uint8ClampedArray; width: number; height: number }, name: string): void {
  designImage = image;
  designLines = null;
  sourceKind = "image";
  sourceName = name;
  sourceText = name;
  $("file-meta").textContent = `${name}: ${image.width}×${image.height} image.`;
  drawView();
}

function setDesignLines(lines: Polyline[], width: number, height: number, name: string): void {
  designLines = { lines, width, height };
  designImage = null;
  sourceKind = "svg";
  sourceName = name;
  sourceText = name;
  $("file-meta").textContent = `${name}: ${lines.length} paths.`;
  drawView();
}

async function readFile(file: File): Promise<void> {
  const name = file.name;
  if (/\.(gcode|nc|txt|gco)$/i.test(name)) {
    sourceKind = "gcode";
    loadGcode(await file.text(), name);
    return;
  }
  if (/\.svg$/i.test(name) || file.type === "image/svg+xml") {
    sourceText = await file.text();
    const svg = svgToPolylines(sourceText);
    setDesignLines(svg.lines, svg.width, svg.height, name);
    return;
  }
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 320 / Math.max(bitmap.width, bitmap.height));
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  setDesignImage(ctx.getImageData(0, 0, canvas.width, canvas.height), name);
}

$("gcode-file").addEventListener("change", (event) => {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (file) void readFile(file);
});
$("design-file").addEventListener("change", (event) => {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (file) void readFile(file);
});
$("photo-camera").addEventListener("change", (event) => {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (file) void readFile(file);
});
$("photo-gallery").addEventListener("change", (event) => {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (file) void readFile(file);
});

$("make-text").addEventListener("click", () => {
  const text = $<HTMLInputElement>("design-text").value.trim() || "HUENIT";
  const design = textDesign(text, num("text-size") || 8);
  setDesignLines(design.lines, design.width, design.height, `text:${text}`);
});

$("make-filled").addEventListener("click", () => {
  void (async () => {
    await ensureFilledFonts();
    const text = $<HTMLInputElement>("design-text").value.trim() || "HUENIT";
    const font = $<HTMLSelectElement>("filled-font").value as FilledFontId;
    setDesignImage(renderFilledText(text, font, Math.max(48, (num("text-size") || 8) * 10)), `filled:${text}`);
    $<HTMLSelectElement>("raster-mode").value = "threshold";
  })();
});

$("make-qr").addEventListener("click", () => {
  try {
    const text = $<HTMLInputElement>("qr-text").value.trim() || "HUENIT";
    setDesignImage(qrRaster(text), `qr:${text}`);
    $<HTMLSelectElement>("raster-mode").value = "threshold";
  } catch (error) {
    $("file-meta").textContent = error instanceof Error ? error.message : "Could not build the QR code";
  }
});

$("make-shape").addEventListener("click", () => {
  const kind = $<HTMLSelectElement>("quick-shape").value;
  const size = 40;
  if (kind === "circle") setDesignLines(circleOutline(size), size, size, "circle");
  else if (kind === "triangle") setDesignLines(triangleOutline(size), size, size, "triangle");
  else setDesignLines(rectangleBorder(size, size * 0.7), size, size * 0.7, "border");
});

const drop = $("drop");
drop.addEventListener("dragover", (event) => {
  event.preventDefault();
  drop.classList.add("drag");
});
drop.addEventListener("dragleave", () => drop.classList.remove("drag"));
drop.addEventListener("drop", (event) => {
  event.preventDefault();
  drop.classList.remove("drag");
  const file = event.dataTransfer?.files[0];
  if (file) void readFile(file);
});

async function ensureReference(): Promise<boolean> {
  if (!$<HTMLInputElement>("need-reference").checked) return true;
  if (!reference) {
    $("progress-text").textContent = "Save a reference mark first: jog to a marked point and press Save current pose as reference.";
    showTab("run");
    return false;
  }
  await sendLines(["G90", `G0 X${reference.x} Y${reference.y} Z${reference.z} F2400`, "M400", CMD_QUERY_POSE]);
  return confirmAction(
    `Re-reference: the tip should be on the marked point at X${reference.x.toFixed(1)} Y${reference.y.toFixed(1)}. Confirm before the job.`,
  );
}

function runnableCommands(): GcodeCommand[] {
  const corrected = rewriteMotionWithSkew(gcodeText, skew);
  return parseGcode(corrected).commands;
}

$("run").addEventListener("click", () => {
  void (async () => {
    if (!session.isOpen) {
      $("progress-text").textContent = "Connect the arm or the mock arm first.";
      return;
    }
    if (commands.length === 0) {
      $("progress-text").textContent = "Load G-code first.";
      return;
    }
    if (fileContainsG28(commands)) {
      $("progress-text").textContent = "This file contains G28. G28 is blocked because the arm has no limit switches.";
      return;
    }
    if (!(await ensureReference())) return;
    if (!sessionBurnConfirmed) {
      const laserJob = fileUsesLaser(commands);
      const ok = await confirmAction(
        laserJob
          ? "First burn of this session. This job turns the laser on. Wear appropriate eye protection and keep the beam path clear. Continue?"
          : "First run of this session. Confirm the arm path is clear. Continue?",
      );
      if (!ok) return;
      sessionBurnConfirmed = true;
    }
    const runCommands = runnableCommands();
    jobStartedAt = Date.now();
    jobSeconds = estimateJobSeconds(runCommands).seconds;
    try {
      await streamer.run(runCommands, {
        waitForMotion: $<HTMLInputElement>("wait-motion").checked,
      });
    } catch (error) {
      $("progress-text").textContent = error instanceof Error ? error.message : "Stream failed";
    } finally {
      await laserOff("job end");
      $("time-left").textContent = jobStartedAt ? `Last job ran in ${formatDuration((Date.now() - jobStartedAt) / 1000)}` : "";
    }
  })();
});

$("pause").addEventListener("click", () => streamer.pause());
$("resume").addEventListener("click", () => streamer.resume());

$("manual").addEventListener("submit", (event) => {
  event.preventDefault();
  const input = $<HTMLInputElement>("manual-cmd");
  const command = rewriteLaserGcode(input.value.trim(), num("power") || 70);
  if (!command || !session.isOpen) return;
  input.value = "";
  void session.command(command, timeoutForCommand(command)).catch((error: unknown) => {
    logLine(`! ${error instanceof Error ? error.message : "Command failed"}`);
  });
});

for (const button of document.querySelectorAll<HTMLButtonElement>("[data-jog]")) {
  button.addEventListener("click", () => {
    const spec = button.dataset.jog ?? "";
    const axis = spec[0] as "X" | "Y" | "Z";
    const sign = spec[1] === "-" ? -1 : 1;
    const step = Number($<HTMLSelectElement>("step").value) * sign;
    if (!session.isOpen) return;
    void sendLines(jogCommands(axis, step)).catch((error: unknown) => {
      logLine(`! ${error instanceof Error ? error.message : "Jog failed"}`);
    });
  });
}

$("home").addEventListener("click", () => {
  if (session.isOpen) void sendLines(homeCommands());
});
$("motors-off").addEventListener("click", () => {
  if (session.isOpen) void session.command(CMD_MOTORS_OFF, 5000);
});
$("motors-on").addEventListener("click", () => {
  if (session.isOpen) void sendLines([CMD_MOTORS_ON, "M1008 A1", "G90"]);
});

$("laser-on").addEventListener("click", () => {
  void (async () => {
    const ok = await confirmAction("Turn the 2.5 W laser on? This is a class 4 laser. Use eye protection.");
    if (!ok || !session.isOpen) return;
    const power = Number($<HTMLInputElement>("laser-power").value) / 100;
    if (currentDialect() === "huenit") await session.command(LASER_ARM_COMMAND, 5000);
    await session.command(laserOnCommand(power, currentScale()), 5000);
    laser = { on: true, power, rawS: 0, mode: "constant", inlinePower: 0 };
    $("laser-state").textContent = `Laser on · ${Math.round(power * 100)}%`;
    watchdog.setLaser(true);
  })();
});
$("laser-off").addEventListener("click", () => void laserOff("manual"));
$("laser-guide").addEventListener("click", () => {
  void (async () => {
    const ok = await confirmAction("Turn on the low-power guide beam? Wear eye protection.");
    if (!ok || !session.isOpen) return;
    if (currentDialect() === "huenit") {
      await session.command(LASER_ARM_COMMAND, 5000);
      await session.command(LASER_GUIDE_COMMAND, 5000);
    } else {
      await session.command(laserOnCommand(0.05, currentScale()), 5000);
    }
    laser = { on: true, power: 0.05, rawS: 50, mode: "constant", inlinePower: 0 };
    $("laser-state").textContent = "Guide beam on";
    watchdog.setLaser(true);
  })();
});

function showTab(name: string): void {
  for (const tab of document.querySelectorAll<HTMLElement>(".tab")) tab.classList.add("hidden");
  $(`tab-${name}`).classList.remove("hidden");
  for (const button of document.querySelectorAll<HTMLButtonElement>(".tabs button")) {
    button.classList.toggle("active", button.dataset.tab === name);
  }
  if (name === "preview") {
    scene?.resize();
    scene?.render();
  }
  if (name === "jobs") void renderJobs();
}

for (const button of document.querySelectorAll<HTMLButtonElement>(".tabs button")) {
  button.addEventListener("click", () => showTab(button.dataset.tab ?? "place"));
}

for (const button of document.querySelectorAll<HTMLButtonElement>(".flow button")) {
  button.addEventListener("click", () => {
    const step = button.dataset.flow;
    if (step === "connect") {
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    if (step === "design" || step === "lineup") {
      showTab("place");
      const target = step === "design" ? document.querySelector("#tab-place .card") : $("lineup").closest(".card");
      target?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (step === "frame") {
      $("frame").click();
      return;
    }
    if (step === "burn") {
      showTab("run");
      $("run").click();
    }
  });
}

function refreshPreview(): void {
  path = simulatePath(commands, { x: 0, y: 180, z: 0 }, currentScale());
  scene?.setPath(path);
  previewT = 0;
  $<HTMLInputElement>("scrub").value = "0";
  const burns = path.segments.filter((segment) => segment.burn).length;
  const passes = countPasses(gcodeText);
  $("preview-status").textContent = path.segments.length
    ? `${path.segments.length} moves, ${burns} burned, ${passes} pass${passes === 1 ? "" : "es"}. Travel is blue-gray. Burned path follows laser power.`
    : "No motion in this file.";
}

function ensureScene(): void {
  if (scene) return;
  scene = new ArmScene($<HTMLCanvasElement>("sim"));
  const tick = () => {
    if (previewPlaying && path) {
      previewT = Math.min(1, previewT + 0.002 * Number($<HTMLInputElement>("speed").value));
      if (previewT >= 1) previewPlaying = false;
      $<HTMLInputElement>("scrub").value = String(Math.round(previewT * 1000));
      const point = pointAlong(path, previewT);
      scene?.setPose(point, point.laserOn, point.power);
    }
    scene?.render();
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

$("play").addEventListener("click", () => {
  ensureScene();
  previewPlaying = true;
});
$("pause-preview").addEventListener("click", () => {
  previewPlaying = false;
});
$("scrub").addEventListener("input", () => {
  previewPlaying = false;
  previewT = Number($<HTMLInputElement>("scrub").value) / 1000;
  if (path) {
    const point = pointAlong(path, previewT);
    scene?.setPose(point, point.laserOn, point.power);
  }
});

function drawSample(): void {
  view.width = 640;
  view.height = 480;
  viewCtx.fillStyle = "#d9d3c7";
  viewCtx.fillRect(0, 0, view.width, view.height);
  viewCtx.save();
  viewCtx.translate(320, 240);
  viewCtx.rotate((25 * Math.PI) / 180);
  viewCtx.fillStyle = "#3d342c";
  viewCtx.fillRect(-170, -110, 340, 220);
  viewCtx.restore();
  viewImage = viewCtx.getImageData(0, 0, view.width, view.height);
  const pairs: CalibrationPair[] = [
    { pixel: { x: 0, y: 0 }, arm: { x: -90, y: 140 } },
    { pixel: { x: 639, y: 0 }, arm: { x: 90, y: 140 } },
    { pixel: { x: 639, y: 479 }, arm: { x: 90, y: 260 } },
    { pixel: { x: 0, y: 479 }, arm: { x: -90, y: 260 } },
  ];
  homography = fitHomography(pairs);
  capturePose = { x: num("cap-x"), y: num("cap-y"), z: num("cap-z") };
  $("camera-status").textContent = "Sample work area. Pixel mapping is a stand-in until a real capture is calibrated.";
  drawView();
}

function drawView(): void {
  if (viewImage) viewCtx.putImageData(viewImage, 0, 0);
  const outline = detectedShape?.outline ?? borderPixels;
  if (outline.length > 1) {
    viewCtx.strokeStyle = "#1f9d6a";
    viewCtx.lineWidth = 2;
    viewCtx.beginPath();
    viewCtx.moveTo(outline[0]!.x, outline[0]!.y);
    for (const point of outline) viewCtx.lineTo(point.x, point.y);
    viewCtx.closePath();
    viewCtx.stroke();
  }
  if (detectedShape) {
    viewCtx.fillStyle = "#1d4ed8";
    viewCtx.beginPath();
    viewCtx.arc(detectedShape.centroid.x, detectedShape.centroid.y, 5, 0, Math.PI * 2);
    viewCtx.fill();
    if (detectedShape.incenter) {
      viewCtx.fillStyle = "#7c3aed";
      viewCtx.beginPath();
      viewCtx.arc(detectedShape.incenter.x, detectedShape.incenter.y, 4, 0, Math.PI * 2);
      viewCtx.fill();
    }
  }
  const inverse = homography ? invertHomography(homography) : null;
  if (inverse) {
    const corners = placementCorners(placementFromInputs());
    viewCtx.strokeStyle = "#c2410c";
    viewCtx.lineWidth = 2;
    viewCtx.beginPath();
    corners.forEach((corner, index) => {
      const pixel = applyHomography(inverse, corner);
      if (!pixel) return;
      if (index === 0) viewCtx.moveTo(pixel.x, pixel.y);
      else viewCtx.lineTo(pixel.x, pixel.y);
    });
    viewCtx.closePath();
    viewCtx.stroke();
    if (designLines) {
      const place = placementFromInputs();
      viewCtx.strokeStyle = "#9a3412";
      viewCtx.lineWidth = 1.5;
      for (const line of designLines.lines) {
        if (line.points.length < 2) continue;
        viewCtx.beginPath();
        line.points.forEach((point, index) => {
          const arm = designPointToArm(
            (point.x / designLines!.width) * place.widthMm,
            (point.y / designLines!.height) * place.heightMm,
            place,
          );
          const pixel = applyHomography(inverse, arm);
          if (!pixel) return;
          if (index === 0) viewCtx.moveTo(pixel.x, pixel.y);
          else viewCtx.lineTo(pixel.x, pixel.y);
        });
        viewCtx.stroke();
      }
    }
  }
  for (const pair of calibration) {
    viewCtx.fillStyle = "#1d4ed8";
    viewCtx.beginPath();
    viewCtx.arc(pair.pixel.x, pair.pixel.y, 4, 0, Math.PI * 2);
    viewCtx.fill();
  }
}

function canvasPoint(event: PointerEvent): Point2 {
  const rect = view.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * view.width,
    y: ((event.clientY - rect.top) / rect.height) * view.height,
  };
}

view.addEventListener("pointerdown", (event) => {
  const point = canvasPoint(event);
  pendingPixel = point;
  if (homography) {
    const arm = applyHomography(homography, point);
    if (arm) dragStart = { x: arm.x, y: arm.y, cx: placement.centerX, cy: placement.centerY };
  }
  view.setPointerCapture(event.pointerId);
});
view.addEventListener("pointermove", (event) => {
  if (!dragStart || !homography) return;
  const arm = applyHomography(homography, canvasPoint(event));
  if (!arm) return;
  writePlacement({
    ...placementFromInputs(),
    centerX: dragStart.cx + (arm.x - dragStart.x),
    centerY: dragStart.cy + (arm.y - dragStart.y),
  });
});
view.addEventListener("pointerup", () => {
  dragStart = null;
});
view.addEventListener("wheel", (event) => {
  event.preventDefault();
  const place = placementFromInputs();
  const factor = event.deltaY > 0 ? 0.95 : 1.05;
  writePlacement({ ...place, widthMm: place.widthMm * factor, heightMm: place.heightMm * factor });
}, { passive: false });

$("sample-view").addEventListener("click", () => drawSample());

$("move-capture").addEventListener("click", () => {
  void (async () => {
    if (!session.isOpen) {
      $("camera-status").textContent = "Connect the arm before moving to the capture pose.";
      return;
    }
    const pose = { x: num("cap-x"), y: num("cap-y"), z: num("cap-z") };
    await sendLines(["G90", `G0 X${pose.x} Y${pose.y} Z${pose.z} F2400`, "M400", CMD_QUERY_POSE]);
    capturePose = pose;
    $("camera-status").textContent = `At capture pose ${formatPose(pose)}. Snap next. Pixel mapping is valid only for this pose.`;
  })();
});

async function showJpeg(frame: Uint8Array): Promise<void> {
  const copy = new Uint8Array(frame.byteLength);
  copy.set(frame);
  const blob = new Blob([copy], { type: "image/jpeg" });
  const bitmap = await createImageBitmap(blob);
  view.width = bitmap.width;
  view.height = bitmap.height;
  viewCtx.drawImage(bitmap, 0, 0);
  viewImage = viewCtx.getImageData(0, 0, view.width, view.height);
  detectedShape = null;
  drawView();
}

async function snapArmCamera(): Promise<Uint8Array> {
  const state = emptyAssembly();
  const stop = session.onLine((line) => ingestCameraLine(state, line));
  try {
    await session.command(CAMERA_PING_COMMAND, 8000);
    if (!state.pong) throw new Error("Camera did not answer CAMPING. Install the bridge, remount the camera, and press its button.");
    const finished = new Promise<void>((resolve, reject) => {
      const started = Date.now();
      const timer = window.setInterval(() => {
        if (state.done) {
          window.clearInterval(timer);
          resolve();
        } else if (Date.now() - started > 12000) {
          window.clearInterval(timer);
          reject(new Error("Camera snapshot timed out."));
        }
      }, 30);
    });
    await session.command(CAMERA_SNAP_COMMAND, 8000);
    await finished;
    return finishCameraImage(state);
  } finally {
    stop();
  }
}

$("snap-arm").addEventListener("click", () => {
  void (async () => {
    if (!session.isOpen) {
      $("camera-status").textContent = "Connect the arm first. The camera is reached through that same link.";
      return;
    }
    if (!capturePose) {
      $("camera-status").textContent = "Move to the capture pose before snapping.";
      return;
    }
    $("camera-status").textContent = "Pinging the camera bridge…";
    try {
      const frame = await snapArmCamera();
      await showJpeg(frame);
      $("camera-status").textContent = "Frame received through the arm link. Line up the workpiece next.";
    } catch (error) {
      $("camera-status").textContent =
        error instanceof Error
          ? `${error.message} Use the phone or webcam if the bridge is not installed.`
          : "Camera snapshot failed. Use the phone or webcam.";
    }
  })();
});

$("webcam").addEventListener("click", () => {
  void (async () => {
    try {
      webcamStream?.getTracks().forEach((track) => track.stop());
      webcamStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
      const video = $<HTMLVideoElement>("video");
      video.srcObject = webcamStream;
      await video.play();
      view.width = video.videoWidth || 640;
      view.height = video.videoHeight || 480;
      viewCtx.drawImage(video, 0, 0, view.width, view.height);
      viewImage = viewCtx.getImageData(0, 0, view.width, view.height);
      $("camera-status").textContent = "Phone or webcam view. Calibrate this view at the capture pose before mapping to the arm.";
      drawView();
    } catch (error) {
      $("camera-status").textContent = error instanceof Error ? error.message : "Camera permission failed";
    }
  })();
});

$("cam-serial").addEventListener("click", () => {
  void (async () => {
    try {
      cameraLink = new CameraSerialLink();
      await cameraLink.connect(num("cam-baud"));
      $("camera-status").textContent = "Advanced camera serial is open. Waiting for a JPEG frame.";
      const started = Date.now();
      const timer = window.setInterval(() => {
        const frame = cameraLink?.latestFrame();
        if (frame) {
          window.clearInterval(timer);
          void showJpeg(frame);
          $("camera-status").textContent = "Frame received from the camera’s own USB port.";
        } else if (Date.now() - started > 4000) {
          window.clearInterval(timer);
          $("camera-status").textContent = "No JPEG frame arrived on the camera serial port.";
        }
      }, 200);
    } catch (error) {
      $("camera-status").textContent = error instanceof Error ? error.message : "Could not open the camera serial port";
    }
  })();
});

$("install-bridge").addEventListener("click", () => {
  void installCameraBridge((text) => {
    $("camera-status").textContent = text;
  }).catch((error: unknown) => {
    $("camera-status").textContent = error instanceof Error ? error.message : "Camera bridge install failed";
  });
});

$("detect").addEventListener("click", () => {
  if (!viewImage) {
    $("cal-status").textContent = "Snap or load a view first.";
    return;
  }
  const found = detectWorkpieceBorder(viewImage.data, viewImage.width, viewImage.height);
  if (!found) {
    $("cal-status").textContent = "No workpiece border found.";
    return;
  }
  borderPixels = found.points;
  $("cal-status").textContent = `Border found, ${found.points.length} points.`;
  drawView();
});

function mappedShape(shape: ShapeDetection): ShapeDetection | null {
  if (!homography) return null;
  return mapShape(shape, (point) => applyHomography(homography!, point));
}

$("lineup").addEventListener("click", () => {
  if (!viewImage) {
    $("shape-status").textContent = "Snap a camera view first.";
    return;
  }
  const found = detectWorkpieceShape(viewImage);
  if (!found) {
    $("shape-status").textContent = "No workpiece shape found.";
    return;
  }
  detectedShape = found;
  borderPixels = found.outline;
  const armShape = mappedShape(found);
  if (!armShape) {
    $("shape-status").textContent = `${found.kind} detected at ${(found.confidence * 100).toFixed(0)}% confidence. Calibrate this capture pose before mapping to the arm.`;
    drawView();
    return;
  }
  const size = designSize();
  const fitted = fitDesignToShape(
    armShape,
    size.width,
    size.height,
    num("margin"),
    $<HTMLSelectElement>("center-mode").value as CenterMode,
  );
  if (!fitted) {
    $("shape-status").textContent = "The design does not fit inside that workpiece with the current margin.";
    drawView();
    return;
  }
  writePlacement({
    ...fitted,
    rotationDeg: snapRotation(fitted.rotationDeg, $<HTMLInputElement>("snap-rot").checked),
  });
  $("shape-status").textContent = `${found.kind} · ${(found.confidence * 100).toFixed(0)}% · ${armShape.width.toFixed(1)}×${armShape.height.toFixed(1)} mm. Accept or tweak, then frame.`;
});

$("accept-lineup").addEventListener("click", () => {
  $("shape-status").textContent = "Lineup accepted. Frame the job before burning.";
});

$("nudge-left").addEventListener("click", () => {
  const place = placementFromInputs();
  writePlacement({ ...place, centerX: place.centerX - 1 });
});
$("nudge-right").addEventListener("click", () => {
  const place = placementFromInputs();
  writePlacement({ ...place, centerX: place.centerX + 1 });
});
$("rot-left").addEventListener("click", () => {
  const place = placementFromInputs();
  writePlacement({ ...place, rotationDeg: place.rotationDeg - 5 });
});
$("rot-right").addEventListener("click", () => {
  const place = placementFromInputs();
  writePlacement({ ...place, rotationDeg: place.rotationDeg + 5 });
});

$("save-corner").addEventListener("click", () => {
  taughtCorners.push({ x: currentPose.x, y: currentPose.y });
  $("corner-status").textContent = `${taughtCorners.length} corner${taughtCorners.length === 1 ? "" : "s"} saved.`;
});

$("fit-corners").addEventListener("click", () => {
  const size = designSize();
  const fitted = fitDesignToCorners(taughtCorners, size.width, size.height, num("margin"));
  if (!fitted) {
    $("corner-status").textContent = "Save four corners first.";
    return;
  }
  writePlacement(fitted);
  $("corner-status").textContent = "Design fitted to the taught corners.";
});

$("cal-start").addEventListener("click", () => {
  calibration = [];
  homography = null;
  $("cal-status").textContent = "Tap a point on the view, enter its arm X/Y, then save. Repeat for four points.";
  drawView();
});

$("cal-save-point").addEventListener("click", () => {
  if (!pendingPixel) {
    $("cal-status").textContent = "Tap a point on the view first.";
    return;
  }
  calibration.push({ pixel: pendingPixel, arm: { x: num("cal-x"), y: num("cal-y") } });
  $("cal-status").textContent = `${calibration.length} calibration point${calibration.length === 1 ? "" : "s"} saved.`;
  if (calibration.length >= 4) {
    homography = fitHomography(calibration);
    $("cal-status").textContent = homography
      ? "Calibration ready for this capture pose."
      : "Those four points do not define a map. Try again.";
  }
  drawView();
});

$("autofit").addEventListener("click", () => {
  if (!homography || borderPixels.length < 3) {
    $("cal-status").textContent = "Detect a border and finish calibration first.";
    return;
  }
  const armBorder = mapPolygon(homography, borderPixels);
  const size = designSize();
  const fitted = fitPlacementInside(armBorder, size.width, size.height, num("margin"));
  if (!fitted) return;
  writePlacement({
    ...fitted,
    rotationDeg: snapRotation(fitted.rotationDeg, $<HTMLInputElement>("snap-rot").checked),
  });
});

function applyPreset(preset: MaterialPreset): void {
  selectedPresetId = preset.id;
  $<HTMLInputElement>("power").value = String(preset.powerPercent);
  $<HTMLInputElement>("feed").value = String(preset.speedMmMin);
  $<HTMLInputElement>("passes").value = String(preset.passes);
  $<HTMLInputElement>("interval").value = String(preset.lineIntervalMm);
  $<HTMLInputElement>("laser-power").value = String(preset.powerPercent);
  $<HTMLInputElement>("thickness").value = String(preset.thicknessMm ?? 3);
  $<HTMLInputElement>("work-z").value = String(preset.focusZ ?? 0);
  $<HTMLInputElement>("z-step").value = String(preset.zStepMm ?? 0);
  $("preset-note").textContent = `${preset.builtin ? "Starting point. " : "Saved preset. "}${preset.notes}`;
  updateFocusNote();
}

function updateFocusNote(): void {
  const plan = focusForThickness(num("work-z"), num("thickness") || 3, num("thickness") || 3);
  $("focus-note").textContent = plan.note;
}

function renderPresetSelect(): void {
  const select = $<HTMLSelectElement>("preset");
  select.replaceChildren();
  for (const preset of [...BUILTIN_PRESETS, ...customPresets]) {
    const option = document.createElement("option");
    option.value = preset.id;
    option.textContent = preset.builtin ? `${preset.name} · starting point` : preset.name;
    select.append(option);
  }
  select.value = selectedPresetId;
}

$("preset").addEventListener("change", () => {
  const preset = findPreset($<HTMLSelectElement>("preset").value, customPresets);
  if (preset) applyPreset(preset);
});

$("thickness").addEventListener("change", () => {
  const preset = findPreset(selectedPresetId, customPresets);
  const plan = focusForThickness(preset?.focusZ ?? num("work-z"), preset?.thicknessMm ?? 3, num("thickness"));
  $<HTMLInputElement>("work-z").value = plan.focusZ.toFixed(2);
  $("focus-note").textContent = plan.note;
});

$("focus-go").addEventListener("click", () => {
  if (!session.isOpen) return;
  void sendLines(["G90", `G0 Z${num("work-z")} F1200`, "M400", CMD_QUERY_POSE]);
});

$("focus-save").addEventListener("click", () => {
  $<HTMLInputElement>("work-z").value = currentPose.z.toFixed(2);
  updateFocusNote();
  $("preset-save").click();
});

function currentPresetDraft(name: string, id: string): MaterialPreset {
  return clampPreset({
    id,
    name,
    builtin: false,
    powerPercent: num("power"),
    speedMmMin: num("feed"),
    passes: num("passes"),
    lineIntervalMm: num("interval"),
    thicknessMm: num("thickness"),
    focusZ: num("work-z"),
    zStepMm: num("z-step"),
    notes: "Saved on this device.",
  });
}

$("preset-save").addEventListener("click", () => {
  void (async () => {
    const name = $<HTMLInputElement>("preset-name").value.trim() || "My material";
    const existing = customPresets.find((item) => item.id === selectedPresetId && !item.builtin);
    const preset = currentPresetDraft(name, existing?.id ?? newPresetId());
    await saveCustomPreset(preset);
    customPresets = await listCustomPresets();
    selectedPresetId = preset.id;
    renderPresetSelect();
    applyPreset(preset);
  })();
});

$("preset-delete").addEventListener("click", () => {
  void (async () => {
    const preset = customPresets.find((item) => item.id === selectedPresetId);
    if (!preset) {
      $("preset-note").textContent = "Built-in starting points stay in the list. Save a copy to edit and delete your own.";
      return;
    }
    await deleteCustomPreset(preset.id);
    customPresets = await listCustomPresets();
    selectedPresetId = "softwood";
    renderPresetSelect();
    const softwood = findPreset("softwood", customPresets);
    if (softwood) applyPreset(softwood);
  })();
});

$("dialect").addEventListener("change", () => {
  setLaserDialect(currentDialect(), currentScale());
});
$("scale").addEventListener("change", () => {
  setLaserDialect(currentDialect(), currentScale());
});

function generateDesign(): void {
  setLaserDialect(currentDialect(), currentScale());
  const place = placementFromInputs();
  const power = num("power") / 100;
  const feed = num("feed");
  const passes = num("passes");
  const z = num("work-z");
  const zStepMm = num("z-step");
  if (designLines) {
    loadGcode(
      polylinesToGcode(designLines.lines, place, {
        power,
        scale: currentScale(),
        feed,
        travelFeed: 3000,
        z,
        designWidth: designLines.width,
        designHeight: designLines.height,
        passes,
        zStepMm,
      }),
      `${sourceName} placed`,
    );
    return;
  }
  if (designImage) {
    const mode = $<HTMLSelectElement>("raster-mode").value;
    if (mode === "outline") {
      const traced = traceOutline(designImage.data, designImage.width, designImage.height);
      if (traced.length) {
        loadGcode(
          polylinesToGcode(traced, place, {
            power,
            scale: currentScale(),
            feed,
            travelFeed: 3000,
            z,
            designWidth: designImage.width,
            designHeight: designImage.height,
            passes,
            zStepMm,
          }),
          `${sourceName} outline`,
        );
        return;
      }
    }
    loadGcode(
      rasterToGcode(designImage.data, designImage.width, designImage.height, {
        placement: place,
        power,
        scale: currentScale(),
        feed,
        travelFeed: 3000,
        z,
        threshold: 140,
        mode: mode === "outline" ? "threshold" : (mode as "threshold" | "dither" | "grayscale"),
        lineIntervalMm: num("interval"),
        passes,
        zStepMm,
      }),
      `${sourceName} placed`,
    );
    return;
  }
  $("file-meta").textContent = "Load a photo, PNG, JPG, SVG, G-code, text, shape, or QR design first.";
}

$("generate").addEventListener("click", () => generateDesign());

$("grid-generate").addEventListener("click", () => {
  setLaserDialect(currentDialect(), currentScale());
  const place = placementFromInputs();
  const options = {
    placement: place,
    powerMin: num("grid-p0"),
    powerMax: num("grid-p1"),
    powerSteps: num("grid-pc"),
    speedMin: num("grid-s0"),
    speedMax: num("grid-s1"),
    speedSteps: num("grid-sc"),
    cellMm: num("grid-cell"),
    gapMm: 3,
    passes: num("passes"),
    lineIntervalMm: num("interval"),
    z: num("work-z"),
    travelFeed: 3000,
    scale: currentScale(),
    zStepMm: num("z-step"),
  };
  const size = testGridSizeMm(options);
  writePlacement({ ...place, widthMm: size.width, heightMm: size.height });
  sourceKind = "gcode";
  loadGcode(testGridGcode({ ...options, placement: placementFromInputs() }), "laser-test-grid.gcode");
  showTab("preview");
});

$("frame").addEventListener("click", () => {
  void (async () => {
    if (!session.isOpen) return;
    const minimal = $<HTMLInputElement>("frame-power").checked;
    if (minimal) {
      const ok = await confirmAction("Frame with the laser at minimal power? Wear eye protection.");
      if (!ok) return;
    }
    const corners = placementCorners(placementFromInputs()).map((corner) => applySkew(corner, skew));
    const text = frameGcode(corners, {
      z: num("work-z"),
      feed: 1800,
      minimalPower: minimal,
      power: 0.02,
      scale: currentScale(),
    });
    const parsed = parseGcode(text);
    try {
      await streamer.run(parsed.commands, { waitForMotion: true });
    } finally {
      await laserOff("frame");
    }
  })();
});

function refreshReferenceStatus(): void {
  if (!reference) {
    $("reference-status").textContent = skew
      ? "No reference saved. Skew correction is on."
      : "No reference saved.";
    return;
  }
  $("reference-status").textContent = `Reference X${reference.x.toFixed(2)} Y${reference.y.toFixed(2)} Z${reference.z.toFixed(2)}${
    skew ? " · skew correction saved" : ""
  }.`;
}

$("save-reference").addEventListener("click", () => {
  reference = { x: currentPose.x, y: currentPose.y, z: currentPose.z };
  saveJson(REFERENCE_KEY, reference);
  refreshReferenceStatus();
});

$("goto-reference").addEventListener("click", () => {
  if (!session.isOpen || !reference) return;
  void sendLines(["G90", `G0 X${reference.x} Y${reference.y} Z${reference.z} F2400`, "M400", CMD_QUERY_POSE]);
});

$("save-skew").addEventListener("click", () => {
  const measured = {
    x: Number.isFinite(num("skew-mx")) && $<HTMLInputElement>("skew-mx").value !== "" ? num("skew-mx") : currentPose.x,
    y: Number.isFinite(num("skew-my")) && $<HTMLInputElement>("skew-my").value !== "" ? num("skew-my") : currentPose.y,
  };
  const expected = { x: num("skew-ex"), y: num("skew-ey") };
  skew = { measured, expected };
  saveJson(SKEW_KEY, skew);
  refreshReferenceStatus();
});

$("save-skew-b").addEventListener("click", () => {
  if (!skew) {
    $("reference-status").textContent = "Save the first skew mark first.";
    return;
  }
  skew = {
    ...skew,
    measuredB: { x: currentPose.x, y: currentPose.y },
    expectedB: { x: num("skew-ex"), y: num("skew-ey") },
  };
  saveJson(SKEW_KEY, skew);
  refreshReferenceStatus();
});

$("run-checks").addEventListener("click", () => {
  void (async () => {
    const lines: string[] = [];
    const add = (text: string) => {
      lines.push(text);
      $("check-out").textContent = lines.join("\n");
    };
    add(`Serial: ${serialSupported() ? "available" : "not in this browser"}`);
    add(`Bluetooth: ${bluetoothSupported() ? "available" : "not in this browser"}`);
    add("G28: blocked in the app, including the console");
    add(`Laser dialect: ${currentDialect()}`);
    if (!session.isOpen) {
      add("Connect the arm or mock arm to query pose, module, and camera.");
      return;
    }
    try {
      const pose = await session.command(CMD_QUERY_POSE, 5000);
      add(`Pose: ${pose.lines.join(" | ")}`);
    } catch (error) {
      add(`Pose query failed: ${error instanceof Error ? error.message : "error"}`);
    }
    try {
      const module = await session.command(CMD_QUERY_MODULE, 5000);
      add(`Module: ${module.lines.join(" | ")}`);
    } catch (error) {
      add(`Module query failed: ${error instanceof Error ? error.message : "error"}`);
    }
    try {
      const state = emptyAssembly();
      const stop = session.onLine((line) => ingestCameraLine(state, line));
      await session.command(CAMERA_PING_COMMAND, 8000);
      stop();
      add(state.pong ? `Camera bridge: CAMPONG ${state.pong}` : "Camera bridge: no CAMPONG. Install the bridge or use the phone camera.");
    } catch (error) {
      add(`Camera ping failed: ${error instanceof Error ? error.message : "error"}`);
    }
    try {
      await session.command("G28", 2000);
      add("G28 was sent. This should never happen.");
    } catch (error) {
      add(`G28 blocked: ${error instanceof Error ? error.message : "blocked"}`);
    }
  })();
});

async function renderJobs(): Promise<void> {
  const list = $("job-list");
  list.replaceChildren();
  const jobs = await listJobs();
  if (jobs.length === 0) {
    list.textContent = "No saved jobs yet.";
    return;
  }
  for (const job of jobs) {
    const row = document.createElement("article");
    row.className = "job";
    const img = document.createElement("img");
    img.alt = "";
    if (job.thumbnail) img.src = job.thumbnail;
    const body = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = job.name;
    const meta = document.createElement("p");
    meta.className = "note";
    meta.textContent = new Date(job.updatedAt).toLocaleString();
    const actions = document.createElement("div");
    actions.className = "row";
    const rerun = document.createElement("button");
    rerun.type = "button";
    rerun.textContent = "Load";
    rerun.addEventListener("click", () => {
      sourceKind = job.sourceKind;
      sourceName = job.sourceName;
      sourceText = job.sourceText;
      if (job.placement) writePlacement(job.placement);
      $<HTMLInputElement>("power").value = String(Math.round(job.laserPower * 100));
      $<HTMLInputElement>("feed").value = String(job.feed);
      if (job.passes) $<HTMLInputElement>("passes").value = String(job.passes);
      if (job.lineIntervalMm) $<HTMLInputElement>("interval").value = String(job.lineIntervalMm);
      loadGcode(job.finalGcode, job.name);
      showTab("run");
    });
    const rename = document.createElement("button");
    rename.type = "button";
    rename.textContent = "Rename";
    rename.addEventListener("click", () => {
      const name = prompt("Job name", job.name);
      if (!name) return;
      void saveJob({ ...job, name, updatedAt: Date.now() }).then(renderJobs);
    });
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "Delete";
    remove.addEventListener("click", () => void deleteJob(job.id).then(renderJobs));
    actions.append(rerun, rename, remove);
    body.append(title, meta, actions);
    row.append(img, body);
    list.append(row);
  }
}

$("save-job").addEventListener("click", () => {
  void (async () => {
    if (!gcodeText) {
      $("job-list").textContent = "Generate or load G-code before saving.";
      return;
    }
    const thumb = document.createElement("canvas");
    thumb.width = 160;
    thumb.height = 120;
    thumb.getContext("2d")!.drawImage(view, 0, 0, 160, 120);
    const now = Date.now();
    await saveJob({
      id: newJobId(),
      name: sourceName,
      createdAt: now,
      updatedAt: now,
      thumbnail: thumb.toDataURL("image/jpeg", 0.7),
      sourceKind,
      sourceName,
      sourceText,
      finalGcode: gcodeText,
      placement: placementFromInputs(),
      laserPower: num("power") / 100,
      laserScale: currentScale(),
      feed: num("feed"),
      passes: num("passes"),
      lineIntervalMm: num("interval"),
      materialPresetId: selectedPresetId,
    });
    await renderJobs();
  })();
});

for (const id of ["place-x", "place-y", "place-w", "place-h", "place-r", "snap-rot"]) {
  $(id).addEventListener("change", () => {
    writePlacement(placementFromInputs());
  });
}

void listCustomPresets().then((rows) => {
  customPresets = rows;
  renderPresetSelect();
  const preset = findPreset(selectedPresetId, customPresets);
  if (preset) applyPreset(preset);
}).catch(() => {
  renderPresetSelect();
  const preset = findPreset(selectedPresetId, customPresets);
  if (preset) applyPreset(preset);
});

$("preset-note").textContent = CLEAR_ACRYLIC_NOTE;
setLaserDialect("huenit", "s1000");
refreshReferenceStatus();
ensureScene();
drawSample();
void ensureFilledFonts().catch(() => undefined);

if ("serviceWorker" in navigator) {
  void navigator.serviceWorker.register("/sw.js");
}
