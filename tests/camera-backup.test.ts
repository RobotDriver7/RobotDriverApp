import { describe, expect, it } from "vitest";
import {
  looksLikeBridgeMain,
  memoryBackupStore,
  readOriginalStockBackup,
  restorePlan,
  saveDatedCameraBackup,
  saveOriginalStockBackup,
} from "../src/lib/camera-backup";
import { chooseCameraRoot, parseCameraListings } from "../src/lib/camera-repl";
import { CAMERA_START_SCRIPT, cameraButtonForStep } from "../src/lib/camera-buttons";
import { chooseCameraSource } from "../src/lib/camera-source";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const launcher = readFileSync(new URL("../public/camera/main.py", import.meta.url), "utf8");

function store() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
}

describe("camera original backup", () => {
  it("keeps the first stock backup byte-identical across a second and third install", () => {
    const target = store();
    const stock = {
      root: "/flash",
      files: [
        { path: "/flash/boot.py", text: "# stock boot\n" },
        { path: "/flash/RobotData.json", text: "{}" },
      ],
      mainText: null,
      bootText: "# stock boot\n",
    };
    const first = saveOriginalStockBackup(stock, target);
    const original = target.getItem("huenit-camera-original-stock");
    saveDatedCameraBackup([{ path: "/flash/main.py", text: launcher }], target, new Date("2027-01-01T00:00:00Z"));
    const second = saveOriginalStockBackup({
      ...stock,
      files: [...stock.files, { path: "/flash/main.py", text: launcher }],
      mainText: launcher,
    }, target);
    saveDatedCameraBackup([{ path: "/flash/bridge.py", text: "BRIDGE_VERSION = 4\n" }], target, new Date("2027-01-02T00:00:00Z"));
    const third = saveOriginalStockBackup({
      ...stock,
      mainText: launcher,
    }, target);
    expect(first.wrote).toBe(true);
    expect(second.wrote).toBe(false);
    expect(third.wrote).toBe(false);
    expect(target.getItem("huenit-camera-original-stock")).toBe(original);
    expect(readOriginalStockBackup(target)?.hadMain).toBe(false);
    expect(readOriginalStockBackup(target)?.mainText).toBe("");
  });

  it("never saves a bridge main.py as the original", () => {
    const target = store();
    expect(looksLikeBridgeMain(launcher)).toBe(true);
    expect(() => saveOriginalStockBackup({
      root: "/flash",
      files: [{ path: "/flash/main.py", text: launcher }],
      mainText: launcher,
      bootText: "# stock boot\n",
    }, target)).toThrow(/bridge launcher/);
    expect(readOriginalStockBackup(target)).toBeNull();
  });

  it("restores by removing main.py when stock never had one", () => {
    const target = store();
    const saved = saveOriginalStockBackup({
      root: "/flash",
      files: [{ path: "/flash/boot.py", text: "# stock boot\n" }],
      mainText: null,
      bootText: "# stock boot\n",
    }, target);
    expect(restorePlan(saved.backup)).toEqual({
      writeMain: null,
      writeBoot: "# stock boot\n",
      removeMain: true,
      removeBridgeFiles: ["bridge.py", "menu.py", "rd_heap.py", "rd_uart.py", "rd_link.py", "rd_file.py", "rd_find.py", "rd_job.py", "rd_ai.py", "rd_lcd.py", "safe_main.py", "_boot_huenitOS.py", "rd_safe", "main.py.bak", "rd_boot.log"],
    });
  });

  it("treats a stock /flash with boot.py and no main.py as the camera root", () => {
    const listings = parseCameraListings("/|flash\n/flash|boot.py,RobotData.json,freq.conf\n/sd|ERR [Errno 19] ENODEV");
    expect(chooseCameraRoot(listings)).toBe("/flash");
  });
});

describe("camera source and buttons", () => {
  it("uses the real camera whenever USB sees one, and mock only as a fallback", () => {
    expect(chooseCameraSource({
      realUsbCamera: true,
      armLinkOpen: true,
      armIsMock: true,
      bridgeHeard: false,
    }).mock).toBe(false);
    expect(chooseCameraSource({
      realUsbCamera: false,
      armLinkOpen: true,
      armIsMock: true,
      bridgeHeard: false,
    }).kind).toBe("mock");
    expect(chooseCameraSource({
      realUsbCamera: false,
      armLinkOpen: true,
      armIsMock: false,
      bridgeHeard: false,
    }).mock).toBe(false);
  });

  it("refuses a silent mock fallback while a real camera is connected", () => {
    expect(html).not.toMatch(/id="camera-mock"(?![^>]*hidden)/);
    expect(html).toMatch(/id="plug-mock-camera" class="hidden(?: advanced-only)?"/);
    const source = readFileSync(new URL("../src/lib/camera-source.ts", import.meta.url), "utf8");
    expect(source).toMatch(/mockCameraAllowed/);
    const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
    expect(main).toMatch(/The mock camera was not used/);
    expect(main).toMatch(/cameraPrefersMock\(\)/);
  });

  it("ships ready, capturing, and failed pixel states on the camera screen", () => {
    const menu = readFileSync(new URL("../public/camera/menu.py", import.meta.url), "utf8");
    const bridge = readFileSync(new URL("../public/camera/bridge.py", import.meta.url), "utf8");
    expect(menu).toMatch(/CAPTURING/);
    expect(menu).toMatch(/FAILED/);
    expect(menu).toMatch(/READY/);
    expect(menu).toMatch(/def set_mode/);
    expect(menu).toMatch(/def _eyes/);
    expect(menu).toMatch(/lcd\.rotation\(0\)/);
    expect(bridge).toMatch(/set_mode\("Capturing"\)/);
    expect(bridge).toMatch(/set_mode\("Failed"\)/);
    expect(html).toMatch(/Restore original camera software/);
  });

  it("says CanMV starts RobotDriver from boot.py", () => {
    expect(CAMERA_START_SCRIPT).toMatch(/CanMV runs boot\.py on a normal boot and starts RobotDriver/);
    expect(CAMERA_START_SCRIPT).toMatch(/start it over USB/);
    expect(CAMERA_START_SCRIPT).not.toMatch(/twice/);
    expect(cameraButtonForStep("reset")).not.toMatch(/power the arm off/);
    expect(CAMERA_START_SCRIPT).toMatch(/phone USB cable/);
    expect(CAMERA_START_SCRIPT).toMatch(/arm is not used/);
    expect(cameraButtonForStep("reset")).toMatch(/short-press Standby/);
    expect(html).toMatch(/id="camera-source"/);
    expect(html).toMatch(/CanMV runs boot\.py on a normal boot and starts RobotDriver/);
    expect(html).toMatch(/CanMV starts RobotDriver from boot\.py/);
    expect(html).not.toMatch(/press the unlabeled button twice/);
    expect(html).toMatch(/id="camera-auto-launch"/);
    expect(html).toMatch(/id="lineup-preview"/);
    expect(html).toMatch(/id="nudge-up"/);
    expect(html).toMatch(/id="scale-up"/);
    expect(html).not.toMatch(/Press the side button once/);
    expect(html).not.toMatch(/hold BACK/i);
  });
});

describe("memory store stays available for tests", () => {
  it("exposes a memory backup store", () => {
    expect(typeof memoryBackupStore.getItem).toBe("function");
  });
});
