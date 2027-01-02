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

  it("installs, soft-resets, waits for the launcher reply, and takes the test picture", async () => {
    const sim = new CameraSerialSim("stock-home");
    const result = await runSimulatedCameraSetup(sim, "auto");
    expect(sim.cameraWrites.join("")).toMatch(/machine\.reset/);
    expect(sim.cameraWrites.some((line) => line.includes("\x03"))).toBe(true);
    expect(result.pictureBytes).toBeGreaterThan(100);
    expect(result.bootHealed).toBe(true);
  }, 60000);

  it("reopens a stale handle and retries launch even if the pending flag was set", async () => {
    const sim = new CameraSerialSim("stock-repl");
    sim.pendingFlag = true;
    const append = readFileSync(new URL("../public/camera/rd_boot_append.py", import.meta.url), "utf8");
    sim.files.set("/flash/boot.py", `${append}\n# stock boot\n`);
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

  it("does not reinstall a power-cycled camera that is on stock home with current files", async () => {
    const sim = new CameraSerialSim("stock-home");
    const names = ["bridge.py", "menu.py", "main.py", "safe_main.py", "rd_lcd.py", "rd_heap.py", "rd_uart.py", "rd_link.py", "rd_file.py", "rd_find.py", "rd_job.py", "rd_ai.py"];
    for (const name of names) {
      sim.files.set(`/flash/${name}`, readFileSync(new URL(`../public/camera/${name}`, import.meta.url), "utf8"));
    }
    const append = readFileSync(new URL("../public/camera/rd_boot_append.py", import.meta.url), "utf8");
    sim.files.set("/flash/boot.py", `${append}\n# stock boot\n`);
    sim.files.set("/flash/rd_version", "26\n");
    const result = await runSimulatedCameraSetup(sim, "auto");
    expect(result.reinstalled).toBe(false);
    expect(result.pictureBytes).toBeGreaterThan(100);
  }, 60000);

  it("relaunches from the REPL when reset leaves the launcher unfired", async () => {
    const sim = new CameraSerialSim("stock-home");
    sim.launcherBroken = true;
    const names = ["bridge.py", "menu.py", "main.py", "safe_main.py", "rd_lcd.py", "rd_heap.py", "rd_uart.py", "rd_link.py", "rd_file.py", "rd_find.py", "rd_job.py", "rd_ai.py"];
    for (const name of names) {
      sim.files.set(`/flash/${name}`, readFileSync(new URL(`../public/camera/${name}`, import.meta.url), "utf8"));
    }
    const append = readFileSync(new URL("../public/camera/rd_boot_append.py", import.meta.url), "utf8");
    sim.files.set("/flash/boot.py", `${append}\n# stock boot\n`);
    sim.files.set("/flash/rd_version", "26\n");
    await expect(runSimulatedCameraSetup(sim, "auto")).rejects.toThrow(/script did not start|raw REPL|did not answer|stock/i);
    expect(sim.cameraWrites.join("")).toMatch(/machine\.reset/);
  }, 60000);

  it("replays the fix-26 hang: sys.exit boot leaves stock running and Ctrl-C does not stop it", async () => {
    const sim = new CameraSerialSim("stock-home");
    const names = ["bridge.py", "menu.py", "main.py", "safe_main.py", "rd_lcd.py", "rd_heap.py", "rd_uart.py", "rd_link.py", "rd_file.py", "rd_find.py", "rd_job.py", "rd_ai.py"];
    for (const name of names) {
      sim.files.set(`/flash/${name}`, readFileSync(new URL(`../public/camera/${name}`, import.meta.url), "utf8"));
    }
    sim.files.set("/flash/boot.py", "# RobotDriver camera boot\n# MaixPy runs boot.py, then main.py\nimport sys\nsys.exit()\n# stock viewPage loop\n");
    sim.files.set("/flash/rd_version", "26\n");
    sim.launcherBroken = true;
    saveOriginalStockBackup({
      root: "/flash",
      files: [{ path: "/flash/boot.py", text: "repl = 1\n# stock boot\n" }],
      mainText: null,
      bootText: "repl = 1\n# stock boot\n",
    });
    await expect(runSimulatedCameraSetup(sim, "auto")).rejects.toThrow(/script did not start|raw REPL|did not answer|stock|ENOENT|backup|backed up/i);
  }, 60000);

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
