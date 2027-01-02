import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CAMERA_SETUP_STATES, classifyCameraState, nextCameraSetupMove } from "../src/lib/camera-setup-machine";
import { CameraSerialSim, OWNER_CAMERA_BYTES } from "../src/lib/camera-serial-sim";
import { closeSimulatedSetup, runSimulatedCameraSetup } from "../src/lib/camera-setup-run";
import { CAMERA_BRIDGE_VERSION } from "../src/lib/camera-bridge";

const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
const menu = readFileSync(new URL("../public/camera/menu.py", import.meta.url), "utf8");
const bridge = readFileSync(new URL("../public/camera/bridge.py", import.meta.url), "utf8");
const boot = readFileSync(new URL("../public/camera/boot.py", import.meta.url), "utf8");

function installBrowserStubs(): void {
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => { store.set(key, value); },
      removeItem: (key: string) => { store.delete(key); },
    },
  });
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: {
      createElement: () => ({ href: "", download: "", click: () => undefined }),
    },
  });
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const path = String(input).replace(/^\//, "");
    const text = readFileSync(new URL(`../public/${path}`, import.meta.url), "utf8");
    return new Response(text);
  }) as typeof fetch;
}

describe("camera setup audit", () => {
  beforeEach(() => installBrowserStubs());
  afterEach(async () => { await closeSimulatedSetup(); });

  it("gives every real camera state a detection rule and a move that does not need a tap", () => {
    expect(classifyCameraState({ text: OWNER_CAMERA_BYTES.loading, cameraOnPhone: true })).toBe("loading");
    expect(classifyCameraState({ text: OWNER_CAMERA_BYTES.stockHome, cameraOnPhone: true })).toBe("stock-home");
    expect(classifyCameraState({ text: "CAMPING\n>>> ", cameraOnPhone: true })).toBe("stock-repl");
    expect(classifyCameraState({ text: OWNER_CAMERA_BYTES.scriptReady, cameraOnPhone: true })).toBe("script-current");
    expect(classifyCameraState({ text: "CAMPONG 1 v15\n", cameraOnPhone: true })).toBe("script-outdated");
    expect(classifyCameraState({ text: `${OWNER_CAMERA_BYTES.scriptError}${OWNER_CAMERA_BYTES.scriptReady}`, cameraOnPhone: true })).toBe("script-error");
    expect(classifyCameraState({ text: "", cameraOnArm: true, cameraOnPhone: false })).toBe("camera-on-arm");
    expect(classifyCameraState({ text: "", cameraOnPhone: false })).toBe("no-camera");
    expect(classifyCameraState({ text: "", cameraOnPhone: true, userStandby: true })).toBe("standby-mid");
    expect(classifyCameraState({ text: "", cameraOnPhone: true, userHeldButton: true })).toBe("button-mid");
    for (const state of CAMERA_SETUP_STATES) {
      expect(nextCameraSetupMove(state)).not.toBe("watch-again");
    }
  });

  it("runs stock home, the REPL echo, and both launch paths through the test picture", async () => {
    for (const launch of ["auto", "manual"] as const) {
      const home = new CameraSerialSim("stock-home");
      const homeRun = await runSimulatedCameraSetup(home, launch);
      expect(homeRun.pictureBytes).toBeGreaterThan(100);
      expect(homeRun.armWrites).toBe(0);
      if (launch === "auto") expect(homeRun.bootHealed, homeRun.log.join(" || ")).toBe(true);
      await closeSimulatedSetup();
    }
    const repl = new CameraSerialSim("stock-repl");
    const replRun = await runSimulatedCameraSetup(repl, "auto");
    expect(replRun.pictureBytes).toBeGreaterThan(100);
    expect(replRun.armWrites).toBe(0);
  }, 120000);

  it("runs the script states, loading, memory error, closed port, and the 0-byte REPL through a picture or a watch", async () => {
    const current = await runSimulatedCameraSetup(new CameraSerialSim("script-current"));
    expect(current.pictureBytes).toBeGreaterThan(100);
    await closeSimulatedSetup();

    const outdated = await runSimulatedCameraSetup(new CameraSerialSim("script-outdated", CAMERA_BRIDGE_VERSION - 1));
    expect(outdated.pictureBytes).toBeGreaterThan(100);
    expect(outdated.bootHealed).toBe(true);
    await closeSimulatedSetup();

    const failed = await runSimulatedCameraSetup(new CameraSerialSim("script-error"));
    expect(failed.pictureBytes).toBeGreaterThan(100);
    await closeSimulatedSetup();

    const loading = await runSimulatedCameraSetup(new CameraSerialSim("loading"));
    expect(loading.pictureBytes).toBeGreaterThan(100);
    await closeSimulatedSetup();

    const memory = await runSimulatedCameraSetup(new CameraSerialSim("memory-error"));
    expect(memory.pictureBytes).toBeGreaterThan(100);
    await closeSimulatedSetup();

    const closed = await runSimulatedCameraSetup(new CameraSerialSim("closed-once"));
    expect(closed.pictureBytes).toBeGreaterThan(100);
    await closeSimulatedSetup();

    const silent = new CameraSerialSim("zero-byte");
    const silentRun = await runSimulatedCameraSetup(silent);
    expect(silentRun.move).toBe("watch-phone");
    expect(silentRun.pictureBytes).toBe(0);

    const arm = new CameraSerialSim("camera-on-arm");
    const armRun = await runSimulatedCameraSetup(arm);
    expect(armRun.move).toBe("watch-phone");
    expect(arm.cameraWrites).toEqual([]);
  }, 420000);

  it("keeps one countdown, the wake lock, the setup chip, and the camera off the arm port", () => {
    expect(main).toMatch(/Checking the camera/);
    expect(main).not.toMatch(/waiting \$\{Math\.ceil\(left \/ 1000\)\} s/);
    expect(main).toMatch(/wakeLock\.setWanted/);
    expect(main).toMatch(/setup-chip/);
    expect(main).toMatch(/formatSetupProgress|paintSetupProgress/);
    expect(main).toMatch(/stopCameraPhoneHeartbeat/);
    expect(bridge).toMatch(/phone_seen_ms/);
    expect(menu).toMatch(/return x, y/);
    expect(menu).toMatch(/_tap_back/);
    expect(boot).toMatch(/RobotDriver camera boot/);
    expect(boot).toMatch(/main\.py/);
    expect(boot).toMatch(/exec\(src\)/);
    expect(boot).not.toMatch(/rd_huenit_once/);
    expect(boot).not.toMatch(/MODE_PERIODIC/);
    expect(boot).not.toMatch(/time\.sleep\(12\)/);
    expect(main).not.toMatch(/Wait for the camera script/);
    expect(menu).toMatch(/state\["arm"\] = False/);
  });
});
