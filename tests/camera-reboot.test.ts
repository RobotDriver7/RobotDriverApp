import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CameraSerialSim } from "../src/lib/camera-serial-sim";
import { closeSimulatedSetup, runSimulatedCameraSetup } from "../src/lib/camera-setup-run";
import { saveOriginalStockBackup } from "../src/lib/camera-backup";

describe("camera install reboot", () => {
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

  afterEach(async () => { await closeSimulatedSetup(); });

  it("installs, resets through CanMV boot.py, starts RobotDriver, and takes the test picture", async () => {
    const sim = new CameraSerialSim("stock-home");
    const led = sim.files.get("/flash/led.py");
    const result = await runSimulatedCameraSetup(sim, "auto");
    expect(sim.cameraWrites.join("")).toMatch(/machine\.reset/);
    expect(sim.cameraWrites.join("")).toMatch(/main\.py/);
    expect(sim.cameraWrites.some((line) => line.includes("\x03"))).toBe(true);
    expect(result.pictureBytes).toBeGreaterThan(100);
    expect(result.bootHealed).toBe(true);
    expect(sim.files.get("/flash/boot.py") || "").toMatch(/RobotDriver camera boot/);
    expect(sim.files.has("/flash/_boot_huenitOS.py")).toBe(false);
    expect(sim.files.get("/flash/led.py")).toBe(led);
  }, 180000);

  it("reopens a stale handle after reset and CanMV starts RobotDriver from boot.py", async () => {
    const sim = new CameraSerialSim("stock-repl");
    sim.pendingFlag = true;
    sim.files.set("/flash/boot.py", readFileSync(new URL("../public/camera/boot.py", import.meta.url), "utf8"));
    sim.files.set("/flash/main.py", "print('main')\n");
    await sim.start(() => undefined);
    await sim.write(new TextEncoder().encode("\x02"));
    await sim.write(new TextEncoder().encode("machine.reset()"));
    expect(sim.stale).toBe(true);
    await expect(sim.write(new TextEncoder().encode("CAMPING 1\n"))).rejects.toThrow(/closed/);
    let text = "";
    await sim.start((chunk) => { text += new TextDecoder().decode(chunk); });
    expect(sim.stale).toBe(false);
    expect(text).toMatch(/RDCAM READY/);
    expect(sim.mode).toBe("script-current");
  });

  it("does not reinstall a camera that already has current RobotDriver boot files", async () => {
    const sim = new CameraSerialSim("stock-home");
    const names = ["bridge.py", "menu.py", "main.py", "safe_main.py", "rd_lcd.py", "rd_heap.py", "rd_uart.py", "rd_link.py", "rd_file.py", "rd_find.py", "rd_job.py", "rd_ai.py", "boot.py"];
    for (const name of names) {
      sim.files.set(`/flash/${name}`, readFileSync(new URL(`../public/camera/${name}`, import.meta.url), "utf8"));
    }
    sim.files.set("/flash/rd_version", "30\n");
    saveOriginalStockBackup({
      root: "/flash",
      files: [{ path: "/flash/boot.py", text: "repl = 1\n# stock boot\n" }],
      mainText: null,
      bootText: "repl = 1\n# stock boot\n",
    });
    const result = await runSimulatedCameraSetup(sim, "auto");
    expect(result.reinstalled).toBe(false);
    expect(result.pictureBytes).toBeGreaterThan(100);
    expect(sim.files.get("/flash/boot.py") || "").toMatch(/RobotDriver camera boot/);
    expect(sim.files.has("/flash/_boot_huenitOS.py")).toBe(false);
  }, 180000);

  it("updates an older camera and starts RobotDriver from CanMV boot.py", async () => {
    const sim = new CameraSerialSim("stock-home");
    const names = ["bridge.py", "menu.py", "main.py", "safe_main.py", "rd_lcd.py", "rd_heap.py", "rd_uart.py", "rd_link.py", "rd_file.py", "rd_find.py", "rd_job.py", "rd_ai.py"];
    for (const name of names) {
      sim.files.set(`/flash/${name}`, readFileSync(new URL(`../public/camera/${name}`, import.meta.url), "utf8"));
    }
    sim.files.set("/flash/boot.py", "repl = 1\n# stock boot\n");
    sim.files.set("/flash/rd_version", "28\n");
    const result = await runSimulatedCameraSetup(sim, "auto");
    expect(result.pictureBytes).toBeGreaterThan(100);
    expect(result.reinstalled).toBe(true);
    expect(sim.files.get("/flash/boot.py") || "").toMatch(/RobotDriver camera boot/);
    expect(sim.cameraWrites.join("")).toMatch(/main\.py/);
    expect(sim.mode).toBe("script-current");
    expect(sim.files.has("/flash/_boot_huenitOS.py")).toBe(false);
  }, 180000);

  it("repairs a sys.exit boot and starts main.py from CanMV boot.py", async () => {
    const sim = new CameraSerialSim("stock-home");
    const names = ["bridge.py", "menu.py", "main.py", "safe_main.py", "rd_lcd.py", "rd_heap.py", "rd_uart.py", "rd_link.py", "rd_file.py", "rd_find.py", "rd_job.py", "rd_ai.py"];
    for (const name of names) {
      sim.files.set(`/flash/${name}`, readFileSync(new URL(`../public/camera/${name}`, import.meta.url), "utf8"));
    }
    sim.files.set("/flash/boot.py", "# RobotDriver camera boot\n# MaixPy runs boot.py, then main.py\nimport sys\nsys.exit()\n# stock viewPage loop\n");
    sim.files.set("/flash/rd_version", "28\n");
    saveOriginalStockBackup({
      root: "/flash",
      files: [{ path: "/flash/boot.py", text: "repl = 1\n# stock boot\n" }],
      mainText: null,
      bootText: "repl = 1\n# stock boot\n",
    });
    const result = await runSimulatedCameraSetup(sim, "auto");
    expect(result.pictureBytes).toBeGreaterThan(100);
    expect(sim.files.get("/flash/boot.py") || "").toMatch(/exec\(src\)/);
    expect(sim.files.get("/flash/boot.py") || "").not.toMatch(/sys\.exit/);
  }, 180000);

  it("keeps the original backup unchanged on a later install", () => {
    const store = new Map<string, string>();
    const target = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => { store.set(key, value); },
    };
    const first = saveOriginalStockBackup({
      root: "/flash",
      files: [{ path: "/flash/boot.py", text: "stock boot" }],
      mainText: null,
      bootText: "stock boot",
    }, target);
    const second = saveOriginalStockBackup({
      root: "/flash",
      files: [{ path: "/flash/boot.py", text: "changed" }],
      mainText: null,
      bootText: "changed",
    }, target);
    expect(first.wrote).toBe(true);
    expect(second.wrote).toBe(false);
    expect(second.backup.bootText).toBe("stock boot");
    const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
    expect(main).toMatch(/Original backup: already saved \(skipped\)/);
  });
});
