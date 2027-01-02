import { describe, expect, it } from "vitest";
import type { BytePort } from "../src/lib/bytes";
import { formatCameraReport } from "../src/lib/camera-report";
import { cameraTraceRxHex, formatCameraTrace, noteCameraFile, noteCameraTrace, resetCameraTrace, traceCameraPort } from "../src/lib/camera-trace";

class EchoPort implements BytePort {
  async write(data: Uint8Array): Promise<void> {
    this.last = data;
  }
  last: Uint8Array = new Uint8Array();
  async start(onChunk: (chunk: Uint8Array) => void): Promise<void> {
    onChunk(new Uint8Array([0x52, 0x44, 0x0a]));
  }
  async close(): Promise<void> {}
}

describe("camera setup trace", () => {
  it("records serial bytes, launch path, file readback, and the last received hex", async () => {
    resetCameraTrace();
    noteCameraTrace("launch", "launch path: delayed boot start after reset", 115200);
    noteCameraFile("/flash/boot.py", "# RobotDriver camera boot\n");
    noteCameraFile("/flash/main.py", "import bridge\n");
    const port = traceCameraPort(new EchoPort(), "Camera serial", 115200);
    await port.start(() => undefined, () => undefined);
    await port.write(new TextEncoder().encode("CAMPING 1\n"));
    await port.close();
    const text = formatCameraTrace();
    expect(text).toMatch(/launch path: delayed boot start after reset/);
    expect(text).toMatch(/\/flash\/boot\.py/);
    expect(text).toMatch(/\/flash\/main\.py/);
    expect(text).toMatch(/CAMPING 1/);
    expect(text).toMatch(/baud 115200/);
    expect(cameraTraceRxHex()).toMatch(/52 44 0a/);
    const report = formatCameraReport({
      createdAt: "2027-01-02T00:00:00.000Z",
      host: "test",
      usbText: "",
      consoleLog: "",
      bootText: "",
      replText: "",
      frameNotes: [],
      frames: [],
      files: [],
      timings: [],
      notes: [],
      setupTrace: text,
    });
    expect(report).toMatch(/Setup serial trace/);
    expect(report).toMatch(/Last 2 KB received, hex/);
  });
});
