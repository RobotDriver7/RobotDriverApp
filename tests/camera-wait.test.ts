import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { BytePort } from "../src/lib/bytes";
import { CAMERA_LAUNCH_SEQUENCE, cameraLaunchWaitText } from "../src/lib/camera-buttons";
import { cameraScriptHeard, exitRunningCameraScript, probeRunningCameraScript, runningCameraStatus, waitForCameraScriptPassive } from "../src/lib/camera-wait";
import { cameraNeedsUpdate } from "../src/lib/setup-assistant";
import { CAMERA_BRIDGE_VERSION } from "../src/lib/camera-bridge";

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
    if (this.reply === "banner" && this.baud === this.bannerBaud) this.emit(`RDCAM READY v${CAMERA_BRIDGE_VERSION}\n`);
  }

  async write(data: Uint8Array): Promise<void> {
    const text = new TextDecoder().decode(data);
    this.writes.push(text);
    if (this.reply === "camping" && this.baud === this.bannerBaud && text.includes("CAMPING")) {
      this.emit(`CAMPONG 1 v${CAMERA_BRIDGE_VERSION}\n`);
    }
  }

  async close(): Promise<void> {
    this.closed = true;
  }

  async setBaud(baudRate: number): Promise<void> {
    this.baud = baudRate;
    if (this.reply === "banner" && this.baud === this.bannerBaud) this.emit(`RDCAM READY v${CAMERA_BRIDGE_VERSION}\n`);
  }

  emit(text: string): void {
    this.onChunk?.(new TextEncoder().encode(text));
  }
}

describe("camera script wait", () => {
  it("uses the owner launch wording and a 90 second countdown", () => {
    expect(CAMERA_LAUNCH_SEQUENCE).toBe(
      "CanMV runs boot.py on a normal boot and starts RobotDriver. If the script is quiet, connect the camera to the phone and start it over USB.",
    );
    expect(cameraLaunchWaitText(90_000)).toContain("waiting 1:30");
    expect(cameraLaunchWaitText(45_000)).toContain("waiting 0:45");
    expect(bridge).toMatch(/RDCAM READY v%d/);
    expect(bridge).toMatch(/banner_on/);
    expect(install).toMatch(/Starting RobotDriver. CanMV also starts it from boot\.py on a normal boot/);
    expect(install).toMatch(/machine\.reset/);
    expect(main).toMatch(/probeCameraBeforeSetup/);
    const setup = main.slice(main.indexOf("async function runCameraSetup"));
    expect(setup.indexOf("probeCameraBeforeSetup")).toBeGreaterThan(-1);
    expect(setup.indexOf("probeCameraBeforeSetup")).toBeLessThan(setup.indexOf("await connectCameraInstall(plugStatus"));
    expect(main).toMatch(/runningCameraStatus/);
    expect(main).not.toMatch(/Wait for the camera script/);
    expect(main).not.toMatch(/Waiting for the camera script/);
    expect(main).toMatch(/Installed, launch sent/);
    expect(main).toMatch(/inspectInstalledCamera/);
    expect(main).toMatch(/confirmCameraFilesPersisted/);
    expect(main).toMatch(/armCameraFilesMatch/);
    expect(main).toMatch(/readArmCameraFilesAfterReset/);
    expect(main).toMatch(/cameraNeedsUpdate\(ping\.version\)/);
    expect(main).not.toMatch(/Install skipped/);
    expect(main).toMatch(/checkCameraReplyInBackground/);
    expect(readFileSync(new URL("../index.html", import.meta.url), "utf8")).toMatch(/Finish anyway/);
    expect(main).toMatch(/showCameraSetupResult/);
    expect(main).toMatch(/formatCameraTrace/);
    expect(main).not.toMatch(/Checking that the camera script answered/);
    expect(main).not.toMatch(/try \$\{attempt\} of \$\{attempts\}/);
    const finish = main.slice(main.indexOf("async function finishCameraFrame"), main.indexOf("async function trySoftwareCameraLaunch"));
    expect(finish).not.toMatch(/probeRunningCameraScript/);
    expect(finish).not.toMatch(/did not answer/);
    const retry = main.slice(main.indexOf('$("plug-retry")'));
    expect(retry).toMatch(/finishCameraFrame/);
    expect(retry.slice(0, 800)).not.toMatch(/installCameraBridge/);
  });

  it("hears the banner at 115200 and at 1500000 without sending an interrupt", async () => {
    for (const baud of [115200, 1_500_000]) {
      const port = new FakeCameraPort(baud, "banner");
      const hit = await waitForCameraScriptPassive({
        open: async (openedBaud) => {
          port.baud = openedBaud;
          return { port, close: () => port.close() };
        },
        timeoutMs: 2500,
        sliceMs: 80,
      });
      expect(hit.line).toMatch(new RegExp(`RDCAM READY v${CAMERA_BRIDGE_VERSION}`));
      expect(hit.baud).toBe(baud);
      expect(port.writes.join("")).not.toMatch(/[\x01\x02\x03]/);
    }
  });

  it("accepts a CAMPING reply and keeps waiting past a short miss", async () => {
    const port = new FakeCameraPort(115200, "camping");
    const ticks: string[] = [];
    const hit = await waitForCameraScriptPassive({
      open: async (openedBaud) => {
        port.baud = openedBaud;
        return { port, close: () => port.close() };
      },
      timeoutMs: 2500,
      sliceMs: 60,
      onTick: (text) => ticks.push(text),
    });
    expect(hit.line).toMatch(new RegExp(`CAMPONG 1 v${CAMERA_BRIDGE_VERSION}`));
    expect(port.writes.some((line) => line.includes("CAMPING"))).toBe(true);
    expect(port.writes.join("")).not.toMatch(/[\x01\x02\x03]/);
    expect(ticks[0]).toMatch(/waiting /);
    expect(cameraScriptHeard("noise\nRDCAM READY v20\n")?.version).toBe(20);
  });

  it("reports a current running script and an outdated one without interrupting", async () => {
    const current = new FakeCameraPort(1_500_000, "camping");
    const currentHit = await probeRunningCameraScript({
      open: async (baud) => {
        current.baud = baud;
        return { port: current, close: () => current.close() };
      },
      timeoutMs: 2000,
      sliceMs: 40,
    });
    expect(currentHit?.version).toBe(CAMERA_BRIDGE_VERSION);
    expect(cameraNeedsUpdate(currentHit?.version || 0)).toBe(false);
    expect(runningCameraStatus(currentHit?.version ?? null, true)).toBe(`RobotDriver camera already running (v${CAMERA_BRIDGE_VERSION}), skipping install`);
    expect(current.writes.join("")).not.toMatch(/[\x01\x02\x03]/);

    const outdated = new FakeCameraPort(115200, "camping");
    const originalWrite = outdated.write.bind(outdated);
    outdated.write = async (data) => {
      const text = new TextDecoder().decode(data);
      outdated.writes.push(text);
      if (text.includes("CAMPING") && outdated.baud === 115200) outdated.emit("CAMPONG 1 v15\n");
    };
    void originalWrite;
    const oldHit = await probeRunningCameraScript({
      open: async (baud) => {
        outdated.baud = baud;
        return { port: outdated, close: () => outdated.close() };
      },
      timeoutMs: 2000,
      sliceMs: 40,
    });
    expect(oldHit?.version).toBe(15);
    expect(cameraNeedsUpdate(oldHit?.version || 0)).toBe(true);
    expect(runningCameraStatus(15, false)).toMatch(/opening the update/);
    await exitRunningCameraScript({
      baud: oldHit?.baud || 115200,
      open: async () => ({ port: outdated, close: () => outdated.close() }),
    });
    expect(outdated.writes.some((line) => line.includes("CAMREPL"))).toBe(true);
    expect(outdated.writes.join("")).not.toMatch(/[\x01\x02\x03]/);
  });

  it("finds a home-screen script when the banner was missed and the first baud is wrong", async () => {
    const port = new FakeCameraPort(115200, "camping");
    const logs: string[] = [];
    const hit = await probeRunningCameraScript({
      bauds: [1_500_000, 115200],
      open: async (baud) => {
        port.baud = baud;
        return { port, close: () => port.close() };
      },
      timeoutMs: 2500,
      sliceMs: 40,
      onLog: (text) => logs.push(text),
    });
    expect(hit?.version).toBe(CAMERA_BRIDGE_VERSION);
    expect(hit?.baud).toBe(115200);
    expect(logs.some((line) => line.startsWith("Probe 1500000 baud:"))).toBe(true);
    expect(logs.some((line) => new RegExp(`CAMPONG 1 v${CAMERA_BRIDGE_VERSION}`).test(line))).toBe(true);
    expect(port.writes.join("")).not.toMatch(/[\x01\x02\x03]/);
  });

  it("auto-continues after Standby and after the button brings the script back", async () => {
    const { nextCameraSetupAction } = await import("../src/lib/camera-wait");
    expect(nextCameraSetupAction({ scriptVersion: null, stockHome: true, currentVersion: 19 })).toBe("install");
    expect(nextCameraSetupAction({ scriptVersion: 19, stockHome: false, currentVersion: 19 })).toBe("picture");
    expect(nextCameraSetupAction({ scriptVersion: 15, stockHome: false, currentVersion: 19 })).toBe("update");
    expect(nextCameraSetupAction({ scriptVersion: null, stockHome: false, currentVersion: 19 })).toBe("wait");
  });

  it("times out after the passive window so Try again can wait again", async () => {
    const port = new FakeCameraPort(9600, "banner");
    await expect(waitForCameraScriptPassive({
      open: async (openedBaud) => {
        port.baud = openedBaud;
        return { port, close: () => port.close() };
      },
      timeoutMs: 400,
      sliceMs: 40,
    })).rejects.toThrow(/No banner or CAMPING reply/);
    expect(port.writes.join("")).not.toMatch(/[\x01\x02\x03]/);
  });
});
