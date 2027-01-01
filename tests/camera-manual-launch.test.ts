import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CAMERA_MANUAL_PROMPT, manualLaunchStatus, waitForManualCameraLaunch } from "../src/lib/camera-manual-launch";
import { CameraSerialSim } from "../src/lib/camera-serial-sim";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");

describe("manual camera launch fallback", () => {
  it("keeps the prompt compact and offers Retry and Cancel", () => {
    expect(CAMERA_MANUAL_PROMPT).toBe("1 Standby. 2 Wait ~10s for HUENIT. 3 Hold unlabeled button ~2s. Keep USB plugged in.");
    expect(manualLaunchStatus(1000, 20_000)).toMatch(/HUENIT loading/);
    expect(manualLaunchStatus(12_000, 20_000)).toMatch(/115200/);
    expect(html).toContain('id="plug-manual-retry"');
    expect(html).toContain('id="plug-manual-cancel"');
    expect(main).toMatch(/waitForManualCameraLaunch/);
    expect(main).toMatch(/finishCameraFrame\(false\)/);
  });

  it("continues when the manual Standby and button hold bring the script back", async () => {
    const sim = new CameraSerialSim("stock-home");
    sim.launcherBroken = true;
    const ticks: string[] = [];
    const waiting = waitForManualCameraLaunch({
      open: async () => {
        await sim.start(() => undefined);
        return { port: sim, close: () => sim.close() };
      },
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
});
