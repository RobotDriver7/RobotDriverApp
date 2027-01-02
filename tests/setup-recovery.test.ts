import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { chooseCameraSource } from "../src/lib/camera-source";
import { armStatusLabel, cameraStatusLabel, formatSplitStatus } from "../src/lib/link-status";
import { retryCameraInstall } from "../src/lib/camera-retry";
import { bundledOwnerOriginal } from "../src/lib/stock-original";
import { restorePlan, saveOriginalStockBackup } from "../src/lib/camera-backup";
import { CAMERA_HANG_MESSAGE, enterRaw, RawRepl } from "../src/lib/camera-repl";
import { MockCameraPort } from "../src/lib/mock-camera";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const install = readFileSync(new URL("../src/lib/camera-install.ts", import.meta.url), "utf8");
const manifest = JSON.parse(readFileSync(new URL("../public/camera/stock-original/MANIFEST.json", import.meta.url), "utf8"));

describe("setup recovery", () => {
  it("skips a new original backup when the owner stock state is already known", () => {
    const store = new Map<string, string>();
    const target = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => { store.set(key, value); },
    };
    const first = saveOriginalStockBackup({
      root: "/flash",
      files: [{ path: "/flash/boot.py", text: "boot" }],
      mainText: null,
      bootText: "boot",
    }, target);
    const second = saveOriginalStockBackup({
      root: "/flash",
      files: [{ path: "/flash/main.py", text: "import bridge\n" }],
      mainText: null,
      bootText: "boot",
    }, target);
    expect(first.wrote).toBe(true);
    expect(second.wrote).toBe(false);
    expect(bundledOwnerOriginal().hadMain).toBe(false);
    expect(restorePlan(bundledOwnerOriginal()).removeMain).toBe(true);
    expect(manifest.ownerTrueOriginal.hadMain).toBe(false);
    expect(install).toMatch(/Backup step skipped/);
    expect(install).toMatch(/bundledOwnerOriginal/);
  });

  it("retries a failed camera install and then reports one final error", async () => {
    let calls = 0;
    await expect(retryCameraInstall(async () => {
      calls += 1;
      throw new Error("write failed");
    }, 3)).rejects.toThrow(/failed after 3 attempts/);
    expect(calls).toBe(3);
    const ok = await retryCameraInstall(async (attempt) => {
      if (attempt < 2) throw new Error("temporary");
      return attempt;
    }, 3);
    expect(ok).toBe(2);
  });

  it("shows arm and camera status separately", () => {
    const camera = chooseCameraSource({
      realUsbCamera: true,
      armLinkOpen: true,
      armIsMock: true,
      bridgeHeard: false,
    });
    expect(armStatusLabel("mock", true)).toBe("Arm: mock");
    expect(cameraStatusLabel(camera)).toBe("Camera: phone USB");
    expect(formatSplitStatus({
      arm: "Arm: mock",
      camera: "Camera: phone USB",
      pose: "X0 Y180",
      laser: "Laser off",
    })).toBe("Arm: mock, X0 Y180 · Camera: phone USB · Laser off");
    expect(html).toMatch(/id="pill-camera"/);
    expect(html).not.toMatch(/Mock connected/);
    expect(html).not.toMatch(/The camera script is not running yet/);
    expect(html).toMatch(/phone USB cable/);
    const bridge = readFileSync(new URL("../public/camera/bridge.py", import.meta.url), "utf8");
    expect(bridge).toMatch(/UART\.repl_uart/);
    expect(bridge).toMatch(/CAMPING/);
    const menu = readFileSync(new URL("../public/camera/menu.py", import.meta.url), "utf8");
    expect(menu).toMatch(/lcd\.rotation\(0\)/);
    expect(menu).toMatch(/Preview/);
    expect(menu).toMatch(/Snap test/);
    expect(menu).toMatch(/HUENIT home/);
    expect(menu).not.toMatch(/Robot Control/);
    expect(menu).not.toMatch(/def _icon/);
  });

  it("resets once and catches Ctrl-C during boot when the stock screen ignores the interrupt", async () => {
    expect(install).toMatch(/allowReset: !active\.info\.mock/);
    expect(install).toMatch(/pulseCameraReset/);
    expect(install).toMatch(/1_500_000/);
    const port = new MockCameraPort();
    const repl = new RawRepl(port);
    await port.start((chunk) => repl.feed(chunk));
    await enterRaw(repl, { fast: true, allowReset: false, attempts: 1 });
    expect(CAMERA_HANG_MESSAGE).toMatch(/short-press Standby/);
  });
});
