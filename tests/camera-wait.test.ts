import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { BytePort } from "../src/lib/bytes";
import { CAMERA_LAUNCH_SEQUENCE, cameraLaunchWaitText } from "../src/lib/camera-buttons";
import { cameraScriptHeard, waitForCameraScriptPassive } from "../src/lib/camera-wait";

const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
const install = readFileSync(new URL("../src/lib/camera-install.ts", import.meta.url), "utf8");
const bridge = readFileSync(new URL("../public/camera/bridge.py", import.meta.url), "utf8");

class FakeCameraPort implements BytePort {
  baud = 115200;
  writes: string[] = [];
  closed = false;
  private onChunk: ((chunk: Uint8Array) => void) | null = null;

  constructor(private readonly bannerBaud: number, private readonly reply: "banner" | "camping") {}

  async start(onChunk: (chunk: Uint8Array) => void): Promise<void> {
    this.onChunk = onChunk;
    if (this.reply === "banner" && this.baud === this.bannerBaud) this.emit("RDCAM READY v16\n");
  }

  async write(data: Uint8Array): Promise<void> {
    const text = new TextDecoder().decode(data);
    this.writes.push(text);
    if (this.reply === "camping" && this.baud === this.bannerBaud && text.includes("CAMPING")) {
      this.emit("CAMPONG 1 v16\n");
    }
  }

  async close(): Promise<void> {
    this.closed = true;
  }

  async setBaud(baudRate: number): Promise<void> {
    this.baud = baudRate;
    if (this.reply === "banner" && this.baud === this.bannerBaud) this.emit("RDCAM READY v16\n");
  }

  private emit(text: string): void {
    this.onChunk?.(new TextEncoder().encode(text));
  }
}

describe("camera script wait", () => {
  it("uses the owner launch wording and a 90 second countdown", () => {
    expect(CAMERA_LAUNCH_SEQUENCE).toBe(
      "Press Standby, wait about 10 seconds for the HUENIT software to load, then hold the unlabeled button for about 2 seconds.",
    );
    expect(cameraLaunchWaitText(90_000)).toContain("waiting 1:30");
    expect(cameraLaunchWaitText(45_000)).toContain("waiting 0:45");
    expect(bridge).toMatch(/RDCAM READY v%d/);
    expect(bridge).toMatch(/banner_on/);
    expect(install).toMatch(/Do not enter the REPL or exec main\.py after install/);
    expect(install).not.toMatch(/exec\(open/);
    expect(main).toMatch(/waitForCameraScriptPassive/);
    expect(main).not.toMatch(/try \$\{attempt\} of \$\{attempts\}/);
    const retry = main.slice(main.indexOf('$("plug-retry")'));
    expect(retry).toMatch(/waitForCameraScript/);
    expect(retry.slice(0, 800)).not.toMatch(/installCameraBridge/);
  });

  it("hears the banner at 115200 and at 1500000 without sending an interrupt", async () => {
    for (const baud of [115200, 1_500_000]) {
      const port = new FakeCameraPort(baud, "banner");
      const hit = await waitForCameraScriptPassive({
        open: async () => ({ port, close: () => port.close() }),
        timeoutMs: 2500,
        sliceMs: 80,
      });
      expect(hit.line).toMatch(/RDCAM READY v16/);
      expect(hit.baud).toBe(baud);
      expect(port.writes.join("")).not.toMatch(/[\x01\x02\x03]/);
    }
  });

  it("accepts a CAMPING reply and keeps waiting past a short miss", async () => {
    const port = new FakeCameraPort(115200, "camping");
    const ticks: string[] = [];
    const hit = await waitForCameraScriptPassive({
      open: async () => ({ port, close: () => port.close() }),
      timeoutMs: 2500,
      sliceMs: 60,
      onTick: (text) => ticks.push(text),
    });
    expect(hit.line).toMatch(/CAMPONG 1 v16/);
    expect(port.writes.some((line) => line.includes("CAMPING"))).toBe(true);
    expect(port.writes.join("")).not.toMatch(/[\x01\x02\x03]/);
    expect(ticks[0]).toMatch(/waiting /);
    expect(cameraScriptHeard("noise\nRDCAM READY v16\n")?.version).toBe(16);
  });

  it("times out after the passive window so Try again can wait again", async () => {
    const port = new FakeCameraPort(9600, "banner");
    await expect(waitForCameraScriptPassive({
      open: async () => ({ port, close: () => port.close() }),
      timeoutMs: 400,
      sliceMs: 40,
    })).rejects.toThrow(/No banner or CAMPING reply/);
    expect(port.writes.join("")).not.toMatch(/[\x01\x02\x03]/);
  });
});
