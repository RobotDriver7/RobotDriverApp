import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CAMERA_MANUAL_PROMPT, manualLaunchStatus, waitForManualCameraLaunch } from "../src/lib/camera-manual-launch";
import { CameraSerialSim } from "../src/lib/camera-serial-sim";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");

describe("manual camera launch fallback", () => {
  it("keeps the prompt compact and offers Retry and Cancel", () => {
    expect(CAMERA_MANUAL_PROMPT).toBe("Keep the camera on the phone USB cable. CanMV starts RobotDriver from boot.py. The phone can also start the script.");
    expect(manualLaunchStatus(1000, 20_000)).toMatch(/Waiting for RobotDriver/);
    expect(manualLaunchStatus(12_000, 20_000)).toMatch(/115200/);
    expect(manualLaunchStatus(12_000, 20_000, 1_500_000)).toMatch(/1500000/);
    expect(html).toContain('id="plug-manual-retry"');
    expect(html).toContain('id="plug-manual-cancel"');
    expect(main).toMatch(/waitForManualCameraLaunch/);
    expect(main).toMatch(/finishCameraFrame\(false\)/);
    expect(main).toMatch(/trySoftwareCameraLaunch/);
  });

  it("continues when the manual Standby and button hold bring the script back", async () => {
    const sim = new CameraSerialSim("stock-home");
    sim.launcherBroken = true;
    const ticks: string[] = [];
    const waiting = waitForManualCameraLaunch({
      open: async () => {
        await sim.start(() => undefined);
        return { port: sim, close: async () => undefined };
      },
      sliceMs: 200,
      timeoutMs: 1500,
      onTick: (text) => ticks.push(text),
    });
    await new Promise((resolve) => setTimeout(resolve, 40));
    sim.pressStandby();
    sim.finishLoadingToHome();
    sim.holdButton();
    const hit = await waiting;
    expect(hit.line).toMatch(/RDCAM READY/);
    expect(hit.baud).toBe(115200);
    expect(ticks.length).toBeGreaterThan(0);
    expect(sim.cameraWrites.join("")).not.toMatch(/[\x01\x02\x03]/);
  });

  it("hears the launched script at 1500000 after reopening the port", async () => {
    let opens = 0;
    const hit = await waitForManualCameraLaunch({
      timeoutMs: 2500,
      sliceMs: 80,
      open: async (baud) => {
        opens += 1;
        let onChunk: ((chunk: Uint8Array) => void) | null = null;
        return {
          port: {
            start: async (listener) => {
              onChunk = listener;
              if (baud === 1_500_000) listener(new TextEncoder().encode("RDCAM READY v25\n"));
            },
            write: async () => undefined,
            close: async () => undefined,
          },
          close: async () => undefined,
        };
      },
    });
    expect(hit.baud).toBe(1_500_000);
    expect(hit.line).toMatch(/RDCAM READY v25/);
    expect(opens).toBeGreaterThan(1);
  });
});
