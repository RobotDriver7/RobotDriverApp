import { describe, expect, it } from "vitest";
import {
  CAMERA_REPORT_READ_SCRIPTS,
  cameraReportZip,
  captureCameraFrames,
  formatCameraReport,
  probeCameraRepl,
  reportScriptsAreReadOnly,
} from "../src/lib/camera-report";
import { zipStore } from "../src/lib/zip-store";

describe("camera report", () => {
  it("keeps the REPL probe read-only", () => {
    expect(reportScriptsAreReadOnly()).toBe(true);
    expect(CAMERA_REPORT_READ_SCRIPTS.join("\n")).toMatch(/os\.uname/);
    expect(CAMERA_REPORT_READ_SCRIPTS.join("\n")).toMatch(/listdir\('\/'\)/);
    expect(CAMERA_REPORT_READ_SCRIPTS.join("\n")).toMatch(/listdir\('\/sd'\)/);
    expect(reportScriptsAreReadOnly(["open('/flash/main.py','wb')"])).toBe(false);
  });

  it("reads firmware, folders, and main.py from the mock camera", async () => {
    const probe = await probeCameraRepl(true);
    expect(probe.text).toMatch(/kendryte-k210/);
    expect(probe.text).toMatch(/flash/);
    expect(probe.files.some((file) => file.name === "/flash/main.py" && file.text.includes("stock"))).toBe(true);
    expect(probe.files.some((file) => file.name === "/flash/boot.py")).toBe(true);
  });

  it("captures mock test frames and packs a shareable zip", async () => {
    const frames = await captureCameraFrames(true, 2);
    expect(frames.frames).toHaveLength(2);
    expect(frames.frames[0]!.bytes[0]).toBe(0xff);
    expect(frames.frames[0]!.bytes[1]).toBe(0xd8);
    const report = formatCameraReport({
      createdAt: "2026-12-31T00:00:00.000Z",
      host: "Android app",
      usbText: "VID:PID 0403:6001\nSerial HUECAM",
      consoleLog: ">>>",
      bootText: "MicroPython",
      replText: "kendryte-k210",
      frameNotes: frames.notes,
      frames: frames.frames,
      files: [{ name: "/flash/main.py", text: "print(1)\n" }],
      timings: [{ name: "REPL probe", ms: 12 }],
      notes: ["Read-only report. Camera files were not written."],
    });
    expect(report).toMatch(/HUENIT K210/);
    expect(report).toMatch(/not the phone camera/);
    expect(report).toMatch(/does not write camera files/);
    expect(report).toMatch(/HUECAM/);
    const zip = cameraReportZip({
      createdAt: "2026-12-31T00:00:00.000Z",
      host: "Android app",
      usbText: "HUECAM",
      consoleLog: "",
      bootText: "",
      replText: "",
      frameNotes: frames.notes,
      frames: frames.frames,
      files: [{ name: "/flash/main.py", text: "print(1)\n" }],
      timings: [],
      notes: [],
    });
    const bytes = new Uint8Array(await zip.arrayBuffer());
    const text = new TextDecoder().decode(bytes);
    expect(text).toMatch(/camera-report\.txt/);
    expect(text).toMatch(/frame-1\.jpg/);
    expect(text).toMatch(/flash-main\.py/);
    expect(text).toMatch(/setup-trace\.txt/);
    expect(zipStore([{ name: "frame.jpg", bytes: frames.frames[0]!.bytes }]).size).toBeGreaterThan(20);
  });
});
