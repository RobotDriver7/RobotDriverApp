import type { BytePort } from "./bytes";
import { cameraInstallConnected, disconnectCameraInstall } from "./camera-install";
import { CAMERA_REPL_BAUDS, RawRepl, enterRaw, execRaw, pulseCameraReset, readCameraFile, sleep } from "./camera-repl";
import { logBle } from "./bluetooth";
import { openCameraUsbPort } from "./camera-usb";
import { describeUsbDevice, formatUsbInfo, type UsbInfoRow } from "./camera-usb-info";
import { isArmUsbSerial } from "./ftdi";
import { JpegAssembler } from "./jpeg";
import { MockCameraPort } from "./mock-camera";
import { mockCameraJpeg } from "./mock-jpeg";
import { serialSupported, WebSerialPort } from "./web-serial";
import { zipStore } from "./zip-store";
import { formatCameraTrace, traceCameraPort, withCameraTimeout } from "./camera-trace";

export const CAMERA_REPORT_BAUDS = [115200, 1500000, 921600, 460800, 230400] as const;
export const CAMERA_STREAM_BAUD = 1_500_000;
export const CAMERA_REPL_BAUD = 115200;

export interface CameraReportTiming {
  name: string;
  ms: number;
}

export interface CameraReportFrame {
  name: string;
  bytes: Uint8Array;
  width: number;
  height: number;
}

export interface CameraReportData {
  createdAt: string;
  host: string;
  usbText: string;
  consoleLog: string;
  bootText: string;
  replText: string;
  frameNotes: string[];
  frames: CameraReportFrame[];
  files: Array<{ name: string; text: string }>;
  timings: CameraReportTiming[];
  notes: string[];
  setupTrace?: string;
}

export interface CameraDiagPort {
  port: BytePort;
  label: string;
  mock: boolean;
  baud: number;
}

/** Scripts used by the report. They read the camera and do not write files. */
export const CAMERA_REPORT_READ_SCRIPTS = [
  "import sys, os\nprint(sys.version)\nprint(os.uname())",
  "import os\nprint(os.listdir('/'))",
  "import os\nprint(os.listdir('/sd'))",
  "import os\nprint(os.listdir('/flash'))",
] as const;

export function reportScriptsAreReadOnly(scripts: readonly string[] = CAMERA_REPORT_READ_SCRIPTS): boolean {
  return scripts.every((script) => !/\b(open\(|write\(|remove\(|rename\(|mkdir\(|machine\.reset)/.test(script));
}

function jpegSize(frame: Uint8Array): { width: number; height: number } {
  for (let i = 0; i < frame.length - 8; i++) {
    if (frame[i] !== 0xff) continue;
    const marker = frame[i + 1]!;
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      return { height: (frame[i + 5]! << 8) | frame[i + 6]!, width: (frame[i + 7]! << 8) | frame[i + 8]! };
    }
  }
  return { width: 0, height: 0 };
}

function latin1(bytes: Uint8Array): string {
  let out = "";
  for (const value of bytes) out += value >= 32 || value === 9 || value === 10 || value === 13 ? String.fromCharCode(value) : ".";
  return out;
}

export function formatCameraReport(data: CameraReportData): string {
  const lines = [
    "RobotDriver camera report",
    `Created ${data.createdAt}`,
    `Host ${data.host}`,
    "Camera: HUENIT K210 on the phone USB-C port. This is not the phone camera.",
    "This report is read-only. It does not write camera files. Install and restore stay in the camera installer, after a backup.",
    "",
    "USB",
    data.usbText || "USB info was not read.",
    "",
    "Serial console",
    data.consoleLog.trim() || "No console lines were sent.",
    "",
    "Boot output",
    data.bootText.trim() || "Boot output was not captured.",
    "",
    "MicroPython REPL",
    data.replText.trim() || "REPL probe was not run.",
    "",
    "Test frames",
    data.frameNotes.length ? data.frameNotes.join("\n") : "No test frames were captured.",
    "",
    "Files read",
    data.files.length ? data.files.map((file) => `${file.name} (${file.text.length} chars)`).join("\n") : "No camera files were read.",
    "",
    "Timings",
    data.timings.length ? data.timings.map((item) => `${item.name}: ${item.ms} ms`).join("\n") : "No timings.",
  ];
  if (data.notes.length) {
    lines.push("", "Notes", ...data.notes);
  }
  lines.push("", data.setupTrace?.trim() || formatCameraTrace());
  return lines.join("\n");
}

export function cameraReportZip(data: CameraReportData): Blob {
  const files: Array<{ name: string; text?: string; bytes?: Uint8Array }> = [
    { name: "camera-report.txt", text: formatCameraReport(data) },
  ];
  for (const frame of data.frames) files.push({ name: frame.name, bytes: frame.bytes });
  for (const file of data.files) files.push({ name: file.name.replace(/^\//, "").replace(/\//g, "-"), text: file.text });
  files.push({ name: "setup-trace.txt", text: data.setupTrace?.trim() || formatCameraTrace() });
  return zipStore(files);
}

export async function openCameraDiagPort(baud: number, preferMock: boolean): Promise<CameraDiagPort> {
  if (cameraInstallConnected()) await disconnectCameraInstall(false);
  if (preferMock) {
    const port = new MockCameraPort();
    return { port: traceCameraPort(port, "Mock camera HUECAM", baud), label: "Mock camera HUECAM", mock: true, baud };
  }
  if (serialSupported() && navigator.serial) {
    const serialPort = await navigator.serial.requestPort();
    const info = serialPort.getInfo();
    const serial = ((info as { serialNumber?: string }).serialNumber || "").toUpperCase();
    if (serial.includes("HUEARM")) throw new Error("That port is the arm. Pick the camera port, often named HUECAM.");
    const port = new WebSerialPort(serialPort, baud);
    await withCameraTimeout("Camera serial open", 8000, port.open());
    try {
      await port.setSignals({ dataTerminalReady: false, requestToSend: false });
    } catch {
      // Modem lines may be unavailable.
    }
    const vid = (info.usbVendorId ?? 0).toString(16).padStart(4, "0");
    const pid = (info.usbProductId ?? 0).toString(16).padStart(4, "0");
    const label = `Camera serial ${vid}:${pid}${serial ? ` ${serial}` : ""}`;
    return { port: traceCameraPort(port, label, baud), label, mock: false, baud };
  }
  if (navigator.usb) {
    const opened = await openCameraUsbPort(baud);
    if (isArmUsbSerial(opened.device)) {
      await opened.port.close();
      throw new Error("That USB device is the arm. Pick the camera, often named HUECAM.");
    }
    return { port: traceCameraPort(opened.port, opened.label, baud), label: opened.label, mock: false, baud };
  }
  throw new Error("Camera USB needs the Android app or Chrome on Android.");
}

export class CameraConsole {
  private buffer = "";
  private port: BytePort | null = null;
  label = "";
  baud = CAMERA_REPL_BAUD;

  text(): string {
    return this.buffer;
  }

  async open(baud: number, preferMock: boolean): Promise<string> {
    await this.close();
    const opened = await openCameraDiagPort(baud, preferMock);
    this.port = opened.port;
    this.label = opened.label;
    this.baud = baud;
    this.buffer = "";
    await opened.port.start((chunk) => {
      this.buffer += latin1(chunk);
      if (this.buffer.length > 20000) this.buffer = this.buffer.slice(-16000);
    }, (reason) => {
      this.buffer += `\n[${reason || "Camera USB closed"}]\n`;
    });
    return opened.label;
  }

  async sendLine(line: string): Promise<void> {
    if (!this.port) throw new Error("Open the camera console first.");
    const text = line.endsWith("\r") ? line : `${line}\r\n`;
    const bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i) & 0xff;
    await this.port.write(bytes);
  }

  async captureBoot(waitMs = 2800): Promise<string> {
    if (!this.port) throw new Error("Open the camera console first.");
    this.buffer = "";
    if (this.port.setSignals) {
      await pulseCameraReset(this.port, false);
    } else {
      this.buffer += "This port cannot pulse DTR/RTS. Boot output may be missing.\n";
    }
    await sleep(waitMs);
    return this.buffer;
  }

  async close(): Promise<void> {
    await this.port?.close();
    this.port = null;
  }
}

export async function probeCameraRepl(preferMock: boolean): Promise<{ text: string; files: Array<{ name: string; text: string }>; ms: number }> {
  const started = Date.now();
  const opened = await openCameraDiagPort(CAMERA_REPL_BAUD, preferMock);
  const repl = new RawRepl(opened.port);
  await opened.port.start((chunk) => repl.feed(chunk), () => undefined);
  const files: Array<{ name: string; text: string }> = [];
  const lines = [`Port ${opened.label}`, `Baud ${CAMERA_REPL_BAUD}, then ${CAMERA_REPL_BAUDS.join(", ")}`];
  try {
    try {
      await repl.write("CAMLOG\n");
      await sleep(400);
      const crash = repl.peek();
      if (/CAMLOG/i.test(crash)) {
        lines.push(`Camera screen: ${crash.trim()}`);
        logBle(`camera report screen error ${crash.trim()}`);
      }
      repl.take();
    } catch {
      // The script may already have left the USB link.
    }
    await enterRaw(repl, {
      bauds: CAMERA_REPL_BAUDS,
      fast: opened.mock,
      setBaud: async (baud) => {
        if (opened.port.setBaud) await opened.port.setBaud(baud);
        try {
          await opened.port.setSignals?.({ dataTerminalReady: false, requestToSend: false });
        } catch {
          // Modem lines may be unavailable.
        }
      },
      allowReset: false,
      log: (line) => {
        logBle(line);
        lines.push(line);
      },
    });
    for (const script of CAMERA_REPORT_READ_SCRIPTS) {
      try {
        const reply = (await execRaw(repl, script, 6000)).trim();
        lines.push(`> ${script.split("\n").at(-1)}`);
        lines.push(reply || "(empty)");
      } catch (error) {
        lines.push(`> ${script.split("\n").at(-1)}`);
        lines.push(error instanceof Error ? error.message : "REPL command failed.");
      }
    }
    for (const path of ["/flash/main.py", "/flash/boot.py", "/main.py", "/boot.py", "/sd/main.py"]) {
      try {
        const text = await readCameraFile(repl, path);
        files.push({ name: path, text });
        lines.push(`Read ${path}: ${text.length} chars`);
      } catch (error) {
        lines.push(`Read ${path}: ${error instanceof Error ? error.message : "missing"}`);
      }
    }
    try {
      await repl.write("\x02");
    } catch {
      // Leaving raw mode is best effort.
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "REPL probe failed.";
    lines.push(message);
    logBle(`camera report REPL failed: ${message}`);
  } finally {
    await opened.port.close();
  }
  return { text: lines.join("\n"), files, ms: Date.now() - started };
}

export async function captureCameraFrames(preferMock: boolean, count = 2): Promise<{ frames: CameraReportFrame[]; notes: string[]; ms: number; firstFrameMs: number | null }> {
  const started = Date.now();
  if (preferMock) {
    const jpeg = mockCameraJpeg();
    const size = jpegSize(jpeg);
    const frames = Array.from({ length: count }, (_, index) => ({
      name: `frame-${index + 1}.jpg`,
      bytes: jpeg,
      width: size.width,
      height: size.height,
    }));
    return {
      frames,
      notes: frames.map((frame, index) => `Frame ${index + 1}: ${frame.bytes.length} bytes, ${frame.width}x${frame.height}, mock`),
      ms: Date.now() - started,
      firstFrameMs: 0,
    };
  }
  const opened = await openCameraDiagPort(CAMERA_STREAM_BAUD, false);
  const assembler = new JpegAssembler();
  const frames: CameraReportFrame[] = [];
  let firstFrameMs: number | null = null;
  await opened.port.start((chunk) => {
    for (const frame of assembler.push(chunk)) {
      if (frames.length >= count) return;
      if (firstFrameMs == null) firstFrameMs = Date.now() - started;
      const size = jpegSize(frame);
      frames.push({ name: `frame-${frames.length + 1}.jpg`, bytes: frame, width: size.width, height: size.height });
    }
  }, () => undefined);
  const deadline = Date.now() + 8000;
  while (frames.length < count && Date.now() < deadline) await sleep(40);
  await opened.port.close();
  const notes = frames.map((frame, index) => `Frame ${index + 1}: ${frame.bytes.length} bytes, ${frame.width}x${frame.height}`);
  if (!frames.length) notes.push("No picture arrived. The camera may still be on its menu. Try again.");
  else if (frames.length < count) notes.push(`Only ${frames.length} frame arrived before the wait ended.`);
  if (firstFrameMs != null) notes.push(`First frame after ${firstFrameMs} ms at ${CAMERA_STREAM_BAUD} baud.`);
  return { frames, notes, ms: Date.now() - started, firstFrameMs };
}

export function usbReportText(rows: UsbInfoRow[], host: { installerApi: boolean; liveApi: boolean }): string {
  return formatUsbInfo(rows.map((row) => describeUsbDevice(row, host)));
}
