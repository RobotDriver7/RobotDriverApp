import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { saveOriginalStockBackup } from "../src/lib/camera-backup";
import {
  connectCameraInstallOnPort,
  disconnectCameraInstall,
  installCameraBridge,
  useCameraInstallPort,
} from "../src/lib/camera-install";
import { MockCameraPort } from "../src/lib/mock-camera";
import { CAMERA_BRIDGE_VERSION } from "../src/lib/camera-bridge";
import { cameraBootWithAutoLaunch } from "../src/lib/camera-boot";

const stockBoot = "repl = 1\n# stock boot\n";

describe("camera boot write ENOENT", () => {
  beforeEach(() => {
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
      value: { createElement: () => ({ href: "", download: "", click: () => undefined }) },
    });
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const path = String(input).replace(/^\//, "");
      const text = readFileSync(new URL(`../public/${path}`, import.meta.url), "utf8");
      return new Response(text);
    }) as typeof fetch;
  });

  afterEach(async () => {
    await disconnectCameraInstall();
    useCameraInstallPort(null);
  });

  it("installs over a raw > prompt when the camera is on v23 and a long boot temp name returns ENOENT", async () => {
    const port = new MockCameraPort("# stock camera stream\n", true, "/flash");
    port.rejectWriteNames = ["boot.py.rdnew", "rd_original_boot.py"];
    port.startRaw = true;
    port.files.set("/flash/boot.py", stockBoot);
    port.files.delete("/flash/main.py");
    port.files.set("/flash/bridge.py", "BRIDGE_VERSION = 23\n");
    port.files.set("/flash/rd_version", "23\n");
    saveOriginalStockBackup({
      root: "/flash",
      files: [{ path: "/flash/boot.py", text: stockBoot }],
      mainText: null,
      bootText: stockBoot,
    });
    useCameraInstallPort(port, { label: "Mock camera HUECAM", mock: true });
    const notes: string[] = [];
    await connectCameraInstallOnPort(port, { label: "Mock camera HUECAM", mock: true }, (text) => notes.push(text));
    const installed = await installCameraBridge((text) => notes.push(text), true);
    expect(installed.version).toBe(CAMERA_BRIDGE_VERSION);
    expect(port.files.get("/flash/rd_version")).toBe(`${CAMERA_BRIDGE_VERSION}\n`);
    expect(port.files.get("/flash/bridge.py")).toMatch(new RegExp(`BRIDGE_VERSION = ${CAMERA_BRIDGE_VERSION}`));
    expect(port.files.get("/flash/boot.py") || "").toMatch(/RobotDriver camera boot/);
    expect(port.files.has("/flash/_boot_huenitOS.py")).toBe(false);
    expect(port.files.get("/flash/led.py") || "").toMatch(/ws2812/);
    expect(port.files.has("/flash/rd_original_boot.py")).toBe(false);
    expect(notes.join("\n")).not.toMatch(/No script reply/);
    expect(notes.join("\n")).toMatch(/Camera update installed/);
  }, 180000);

  it("writes the RobotDriver power-up boot when an older launcher is still on the camera", async () => {
    const port = new MockCameraPort("# stock camera stream\n", true, "/flash");
    port.startRaw = true;
    const append = readFileSync(new URL("../public/camera/rd_boot_append.py", import.meta.url), "utf8");
    port.files.set("/flash/boot.py", cameraBootWithAutoLaunch(stockBoot, append));
    port.files.set("/flash/bridge.py", "BRIDGE_VERSION = 23\n");
    port.files.set("/flash/rd_version", "23\n");
    saveOriginalStockBackup({
      root: "/flash",
      files: [{ path: "/flash/boot.py", text: stockBoot }],
      mainText: null,
      bootText: stockBoot,
    });
    useCameraInstallPort(port, { label: "Mock camera HUECAM", mock: true });
    const notes: string[] = [];
    await connectCameraInstallOnPort(port, { label: "Mock camera HUECAM", mock: true }, (text) => notes.push(text));
    const installed = await installCameraBridge((text) => notes.push(text), true);
    expect(installed.version).toBe(CAMERA_BRIDGE_VERSION);
    expect(notes.join("\n")).toMatch(/RobotDriver power-up boot/);
    expect(port.files.get("/flash/boot.py") || "").toMatch(/RobotDriver camera boot/);
    expect(port.files.has("/flash/_boot_huenitOS.py")).toBe(false);
    expect(port.files.get("/flash/led.py") || "").toMatch(/set_color/);
  }, 180000);

  it("names the boot path and leaves a bootable boot.py when that write returns ENOENT", async () => {
    const port = new MockCameraPort("# stock camera stream\n", true, "/flash");
    port.rejectWriteNames = ["boot.py"];
    const append = readFileSync(new URL("../public/camera/rd_boot_append.py", import.meta.url), "utf8");
    port.files.set("/flash/boot.py", cameraBootWithAutoLaunch(stockBoot, append));
    port.files.delete("/flash/main.py");
    port.files.set("/flash/bridge.py", "BRIDGE_VERSION = 23\n");
    port.files.set("/flash/rd_version", "23\n");
    saveOriginalStockBackup({
      root: "/flash",
      files: [{ path: "/flash/boot.py", text: stockBoot }],
      mainText: null,
      bootText: stockBoot,
    });
    useCameraInstallPort(port, { label: "Mock camera HUECAM", mock: true });
    const notes: string[] = [];
    await connectCameraInstallOnPort(port, { label: "Mock camera HUECAM", mock: true }, (text) => notes.push(text));
    const before = port.files.get("/flash/boot.py");
    await expect(installCameraBridge((text) => notes.push(text), true)).rejects.toThrow(/\/flash\/boot\.py/);
    expect(port.files.get("/flash/boot.py")).toBe(before);
    expect(notes.join("\n")).toMatch(/\/flash\/boot\.py/);
    expect(notes.join("\n")).toMatch(/left unchanged/);
  }, 60000);
});
