import { describe, expect, it } from "vitest";
import { cameraImageLines } from "../src/lib/camera-bridge";
import {
  bluetoothPreviewAllowed,
  missingCameraChunks,
  previewOverBluetoothLabel,
  receiveArmCameraImage,
} from "../src/lib/camera-ble-snap";
import { emptyAssembly, ingestCameraLine } from "../src/lib/camera-bridge";
import { GcodeSession } from "../src/lib/session";
import { MockArmPort } from "../src/lib/mock-arm";

function jpeg(): Uint8Array {
  return Uint8Array.from({ length: 120 }, (_, i) => (i * 7) & 0xff);
}

class SlowBleLink {
  readonly lines: string[] = [];
  private listener: ((line: string) => void) | null = null;
  private dropped = false;
  private readonly payload = cameraImageLines(jpeg());

  constructor(private readonly dropChunk: number | null, private readonly mtuDelayMs: number) {}

  onLine(listener: (line: string) => void): () => void {
    this.listener = listener;
    return () => { this.listener = null; };
  }

  async send(line: string): Promise<void> {
    this.lines.push(line);
    await new Promise((resolve) => setTimeout(resolve, this.mtuDelayMs));
    if (line.includes("CAMSNAP")) {
      for (const reply of this.payload) {
        const index = reply.match(/^CAMD (\d+)/)?.[1];
        if (this.dropChunk != null && index === String(this.dropChunk) && !this.dropped) {
          this.dropped = true;
          continue;
        }
        this.listener?.(reply);
      }
      return;
    }
    const get = line.match(/CAMGET (\d+)/);
    if (get) {
      const reply = this.payload.find((item) => item.startsWith(`CAMD ${get[1]} `));
      if (reply) this.listener?.(reply);
    }
  }
}

describe("camera picture over the arm Bluetooth link", () => {
  it("retries a dropped chunk on a slow MTU and reports progress", async () => {
    const link = new SlowBleLink(1, 2);
    const progress: number[] = [];
    const bytes = await receiveArmCameraImage(link, {
      timeoutMs: 2000,
      onProgress: (percent) => progress.push(percent),
    });
    expect(bytes.length).toBe(120);
    expect(link.lines.some((line) => line.includes("CAMGET 1"))).toBe(true);
    expect(progress.at(-1)).toBe(100);
  });

  it("pauses preview while a job or motion is running, and still blocks G28", async () => {
    expect(bluetoothPreviewAllowed({ jobRunning: true, motionBusy: false })).toBe(false);
    expect(bluetoothPreviewAllowed({ jobRunning: false, motionBusy: true })).toBe(false);
    expect(bluetoothPreviewAllowed({ jobRunning: false, motionBusy: false })).toBe(true);
    expect(previewOverBluetoothLabel(0.42)).toBe("Preview over Bluetooth ~0.4 fps");
    const session = new GcodeSession();
    await session.attach(new MockArmPort());
    await expect(session.command("G28", 1000)).rejects.toThrow(/G28/);
    const state = emptyAssembly();
    ingestCameraLine(state, "CAMIMG 10 2 0");
    expect(missingCameraChunks(state)).toEqual([0, 1]);
  });
});
