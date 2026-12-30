import { BluetoothSerialPort, bluetoothSupported } from "./lib/bluetooth";
import { applyHomography, fitHomography, invertHomography, mapPolygon, type CalibrationPair, type Homography } from "./lib/calibration";
import { CameraSerialLink } from "./lib/camera-port";
import { detectWorkpieceBorder, type Point2 } from "./lib/contour";
import { fileContainsG28, parseGcode, type GcodeCommand } from "./lib/gcode";
import { deleteCustomPreset, deleteJob, listCustomPresets, listJobs, newJobId, saveCustomPreset, saveJob, type JobRecord } from "./lib/history";
import { frameGcode, polylinesToGcode, rasterToGcode, svgToPolylines } from "./lib/image-gcode";
import { applyLaserCommand, emptyLaser, fileUsesLaser, laserOnCommand, LASER_OFF_COMMAND, type PowerScale } from "./lib/laser";
import { BUILTIN_PRESETS, CLEAR_ACRYLIC_NOTE, clampPreset, findPreset, newPresetId, type MaterialPreset } from "./lib/materials";
import { MockArmPort } from "./lib/mock-arm";
import { fitPlacementInside, placementCorners, snapRotation, type JobPlacement } from "./lib/placement";
import {
  CMD_HALT,
  CMD_MOTORS_OFF,
  CMD_MOTORS_ON,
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
import { GcodeSession } from "./lib/session";
import { GcodeStreamer } from "./lib/streamer";
import { testGridGcode, testGridSizeMm } from "./lib/test-grid";
import { pointAlong, simulatePath, type SimulatedPath } from "./lib/toolpath";
import { requestArmPort, serialSupported, WebSerialPort } from "./lib/web-serial";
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

if (!serialSupported()) $("unsupported").classList.remove("hidden");

const session = new GcodeSession({
  onLog: (entry) => logLine(`${entry.kind === "tx" ? ">" : entry.kind === "rx" ? "<" : "!"} ${entry.text}`),
  onPose: (pose) => {
    currentPose = pose;
    $("pose").textContent = formatPose(pose);
    scene?.setPose(pose, laser.on, laser.power);
  },
  onClosed: (reason) => {
    void laserOff("Disconnected");
    setLink(reason ? `Disconnected: ${reason}` : "Disconnected");
    $("disconnect").setAttribute("disabled", "true");
  },
});

const streamer = new GcodeStreamer(session, (progress) => {
  const pct = progress.total ? Math.round((progress.sent / progress.total) * 100) : 0;
  $("bar").style.width = `${pct}%`;
  $("progress-text").textContent = `${progress.message} · ${progress.sent}/${progress.total}`;
  if (progress.current) {
    laser = applyLaserCommand(laser, progress.current.command, currentScale());
    $("laser-state").textContent = laser.on ? `Laser on · ${Math.round(laser.power * 100)}%` : "Laser off";
  }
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
let designImage: ImageData | null = null;
let designSvg: { lines: ReturnType<typeof svgToPolylines>["lines"]; width: number; height: number } | null = null;
let viewImage: ImageData | null = null;
let borderPixels: Point2[] = [];
let homography: Homography | null = null;
let calibration: CalibrationPair[] = [];
let pendingPixel: Point2 | null = null;
let capturePose: Pose | null = null;
let placement: JobPlacement = { centerX: 0, centerY: 200, widthMm: 40, heightMm: 40, rotationDeg: 0 };
let cameraLink: CameraSerialLink | null = null;
let webcamStream: MediaStream | null = null;
let dragStart: { x: number; y: number; cx: number; cy: number } | null = null;

const view = $<HTMLCanvasElement>("view");
const viewCtx = view.getContext("2d")!;

function currentScale(): PowerScale {
  return $<HTMLSelectElement>("scale").value as PowerScale;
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
  laser = emptyLaser();
  $("laser-state").textContent = "Laser off";
  if (!session.isOpen) return;
  try {
    await session.command(LASER_OFF_COMMAND, 5000);
  } catch {
    logLine(`! Laser off failed after ${reason}`);
  }
}

async function connectPort(port: WebSerialPort | MockArmPort | BluetoothSerialPort, label: string): Promise<void> {
  if ("open" in port) await port.open();
  await session.attach(port);
  $("disconnect").removeAttribute("disabled");
  setLink(label);
  try {
    await sendLines(["G21", "G90", "M115", CMD_QUERY_POSE]);
  } catch (error) {
    logLine(`! ${error instanceof Error ? error.message : "Handshake failed"}`);
  }
}

$("connect").addEventListener("click", () => {
  void (async () => {
    try {
      const serialPort = await requestArmPort($<HTMLInputElement>("show-all-ports").checked);
      const port = new WebSerialPort(serialPort, Number(baudSelect.value));
      await connectPort(port, `USB serial at ${baudSelect.value} baud`);
    } catch (error) {
      setLink(error instanceof Error ? error.message : "Could not open the serial port");
    }
  })();
});

$("mock").addEventListener("click", () => {
  void connectPort(new MockArmPort(), "Mock arm connected");
});

$("bluetooth").addEventListener("click", () => {
  void (async () => {
    if (!bluetoothSupported()) {
      setLink("This browser does not support Web Bluetooth.");
      return;
    }
    try {
      const port = new BluetoothSerialPort();
      const name = await port.connect();
      await connectPort(port, `Bluetooth: ${name} (experimental)`);
    } catch (error) {
      setLink(error instanceof Error ? error.message : "Bluetooth connection failed");
    }
  })();
});

$("disconnect").addEventListener("click", () => {
  void (async () => {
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
  if (!session.isOpen) return;
  try {
    await session.command(LASER_OFF_COMMAND, 3000);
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

function loadGcode(text: string, name: string): void {
  const parsed = parseGcode(text);
  commands = parsed.commands;
  gcodeText = text;
  sourceName = name;
  sourceText = text;
  $("file-meta").textContent = `${name}: ${parsed.commands.length} commands, ${parsed.sourceLineCount} lines, ${parsed.skippedLineCount} skipped.`;
  if (parsed.warnings.length) $("file-meta").textContent += ` ${parsed.warnings.join(" ")}`;
  $("preview-code").textContent = parsed.commands.slice(0, 40).map((item) => item.command).join("\n");
  refreshPreview();
}

async function readFile(file: File): Promise<void> {
  const name = file.name;
  if (/\.(gcode|nc|txt|gco)$/i.test(name)) {
    sourceKind = "gcode";
    loadGcode(await file.text(), name);
    return;
  }
  if (/\.svg$/i.test(name) || file.type === "image/svg+xml") {
    sourceKind = "svg";
    sourceName = name;
    sourceText = await file.text();
    designSvg = svgToPolylines(sourceText);
    designImage = null;
    $("file-meta").textContent = `${name}: SVG outline, ${designSvg.lines.length} paths.`;
    drawView();
    return;
  }
  sourceKind = "image";
  sourceName = name;
  sourceText = name;
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 320 / Math.max(bitmap.width, bitmap.height));
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  designImage = ctx.getImageData(0, 0, canvas.width, canvas.height);
  designSvg = null;
  $("file-meta").textContent = `${name}: ${canvas.width}×${canvas.height} image.`;
  drawView();
}

$("gcode-file").addEventListener("change", (event) => {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (file) void readFile(file);
});
$("design-file").addEventListener("change", (event) => {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (file) void readFile(file);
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
    if (fileContainsG28(commands) && !$<HTMLInputElement>("allow-g28").checked) {
      $("progress-text").textContent = "This file contains G28. Allow it only if you understand the risk.";
      return;
    }
    if (fileUsesLaser(commands)) {
      const ok = await confirmAction("This job turns the laser on. Wear appropriate eye protection and keep the beam path clear. Continue?");
      if (!ok) return;
    }
    try {
      await streamer.run(commands, {
        waitForMotion: $<HTMLInputElement>("wait-motion").checked,
        allowG28: $<HTMLInputElement>("allow-g28").checked,
      });
    } catch (error) {
      $("progress-text").textContent = error instanceof Error ? error.message : "Stream failed";
    } finally {
      await laserOff("job end");
    }
  })();
});

$("pause").addEventListener("click", () => streamer.pause());
$("resume").addEventListener("click", () => streamer.resume());

$("manual").addEventListener("submit", (event) => {
  event.preventDefault();
  const input = $<HTMLInputElement>("manual-cmd");
  const command = input.value.trim();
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
  if (session.isOpen) void session.command(CMD_MOTORS_ON, 5000);
});

$("laser-on").addEventListener("click", () => {
  void (async () => {
    const ok = await confirmAction("Turn the 2.5 W laser on? This is a class 4 laser. Use eye protection.");
    if (!ok || !session.isOpen) return;
    const power = Number($<HTMLInputElement>("laser-power").value) / 100;
    await session.command(laserOnCommand(power, currentScale()), 5000);
    laser = { on: true, power, rawS: 0, mode: "constant", inlinePower: 0 };
    $("laser-state").textContent = `Laser on · ${Math.round(power * 100)}%`;
  })();
});
$("laser-off").addEventListener("click", () => void laserOff("manual"));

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

function refreshPreview(): void {
  path = simulatePath(commands, { x: 0, y: 180, z: 0 }, currentScale());
  scene?.setPath(path);
  previewT = 0;
  $<HTMLInputElement>("scrub").value = "0";
  $("preview-status").textContent = path.segments.length
    ? `${path.segments.length} moves. Travel is blue-gray. Burned path follows laser power.`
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
  viewCtx.fillStyle = "#3d342c";
  viewCtx.fillRect(150, 110, 340, 250);
  viewCtx.fillStyle = "#c4b49a";
  viewCtx.fillRect(168, 128, 304, 214);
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
  if (borderPixels.length > 1) {
    viewCtx.strokeStyle = "#1f9d6a";
    viewCtx.lineWidth = 2;
    viewCtx.beginPath();
    viewCtx.moveTo(borderPixels[0]!.x, borderPixels[0]!.y);
    for (const point of borderPixels) viewCtx.lineTo(point.x, point.y);
    viewCtx.closePath();
    viewCtx.stroke();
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
  drawView();
}

$("snap-arm").addEventListener("click", () => {
  void (async () => {
    if (!session.isOpen) {
      $("camera-status").textContent = "Connect the arm USB link first. The camera is reached through that same link.";
      return;
    }
    if (!capturePose) {
      $("camera-status").textContent = "Move to the capture pose before snapping.";
      return;
    }
    $("camera-status").textContent = "Listening on the arm USB link for a camera frame…";
    const frame = await session.captureJpeg(2500);
    if (frame) {
      await showJpeg(frame);
      $("camera-status").textContent = "Frame received on the arm USB link.";
      return;
    }
    $("camera-status").textContent =
      "No camera frame arrived on the arm USB link. HUENIT has not published a command that returns camera images through the arm. Use the phone or webcam. A direct camera USB cable is only under Advanced.";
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
  const fitted = fitPlacementInside(armBorder, placement.widthMm || 40, placement.heightMm || 40);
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
  $("preset-note").textContent = `${preset.builtin ? "Starting point. " : "Saved preset. "}${preset.notes}`;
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

$("preset-save").addEventListener("click", () => {
  void (async () => {
    const name = $<HTMLInputElement>("preset-name").value.trim() || "My material";
    const existing = customPresets.find((item) => item.id === selectedPresetId && !item.builtin);
    const preset = clampPreset({
      id: existing?.id ?? newPresetId(),
      name,
      builtin: false,
      powerPercent: num("power"),
      speedMmMin: num("feed"),
      passes: num("passes"),
      lineIntervalMm: num("interval"),
      notes: "Saved on this device.",
    });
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

function generateDesign(): void {
  const place = placementFromInputs();
  const power = num("power") / 100;
  const feed = num("feed");
  const passes = num("passes");
  const z = num("work-z");
  if (designSvg) {
    loadGcode(
      polylinesToGcode(designSvg.lines, place, {
        power,
        scale: currentScale(),
        feed,
        travelFeed: 3000,
        z,
        designWidth: designSvg.width,
        designHeight: designSvg.height,
        passes,
      }),
      `${sourceName} placed`,
    );
    return;
  }
  if (designImage) {
    loadGcode(
      rasterToGcode(designImage.data, designImage.width, designImage.height, {
        placement: place,
        power,
        scale: currentScale(),
        feed,
        travelFeed: 3000,
        z,
        threshold: 140,
        mode: $<HTMLSelectElement>("raster-mode").value as "threshold" | "dither",
        lineIntervalMm: num("interval"),
        passes,
      }),
      `${sourceName} placed`,
    );
    return;
  }
  $("file-meta").textContent = "Load a PNG, JPG, SVG, or G-code design first.";
}

$("generate").addEventListener("click", () => generateDesign());

$("grid-generate").addEventListener("click", () => {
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
    const text = frameGcode(placementCorners(placementFromInputs()), {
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
ensureScene();
drawSample();

if ("serviceWorker" in navigator) {
  void navigator.serviceWorker.register("/sw.js");
}
