import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { saveOriginalStockBackup } from "../src/lib/camera-backup";
import { CAMERA_BRIDGE_VERSION } from "../src/lib/camera-bridge";
import {
  connectCameraInstallOnPort,
  disconnectCameraInstall,
  inspectInstalledCamera,
  installCameraBridge,
  useCameraInstallPort,
} from "../src/lib/camera-install";
import { CAMERA_CHUNK_BYTES, RawRepl, enterRaw, fnv1a, verifyCameraFile, writeCameraFile } from "../src/lib/camera-repl";
import { MockCameraPort } from "../src/lib/mock-camera";
import type { BytePort } from "../src/lib/bytes";

const bridge = readFileSync(new URL("../public/camera/bridge.py", import.meta.url), "utf8");
const stockBoot = "repl = 1\n# stock boot\n";
const names = ["bridge.py", "menu.py", "main.py", "safe_main.py", "rd_lcd.py", "rd_heap.py", "rd_uart.py", "rd_link.py", "rd_file.py", "rd_find.py", "rd_job.py", "rd_ai.py"];

function stubs(): void {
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
}

function bundled(name: string): string {
  return readFileSync(new URL(`../public/camera/${name}`, import.meta.url), "utf8");
}

describe("camera truncated file repair", () => {
  beforeEach(() => stubs());
  afterEach(async () => {
    await disconnectCameraInstall();
    useCameraInstallPort(null);
  });

  it("stops at the first 96-byte chunk prefix of bridge.py", () => {
    const prefix = bridge.slice(0, CAMERA_CHUNK_BYTES);
    expect(CAMERA_CHUNK_BYTES).toBe(96);
    expect(prefix.length).toBe(96);
    expect(bridge.startsWith(prefix)).toBe(true);
    expect(bridge.length).toBeGreaterThan(prefix.length);
    expect(new TextEncoder().encode(bridge).length).toBeGreaterThan(96);
  });

  it("leaves the installed file unchanged when the staging name cannot be opened", async () => {
    const port = new MockCameraPort("print('stock main')\n");
    port.files.set("/flash/bridge.py", "BRIDGE_VERSION = 23\n# kept\n");
    port.rejectWriteNames = ["bridge.py.rdpart"];
    const repl = new RawRepl(port);
    await port.start((chunk) => repl.feed(chunk));
    await enterRaw(repl, { fast: true });
    await expect(writeCameraFile(repl, "/flash/bridge.py", bridge, true)).rejects.toThrow(/bridge\.py/);
    expect(port.files.get("/flash/bridge.py")).toBe("BRIDGE_VERSION = 23\n# kept\n");
  }, 40000);

  it("rejects a write that stops after the first chunk and keeps the previous file", async () => {
    const port = new MockCameraPort("print('stock main')\n");
    port.files.set("/flash/bridge.py", "BRIDGE_VERSION = 23\n# kept\n");
    port.appendLimit = CAMERA_CHUNK_BYTES;
    const repl = new RawRepl(port);
    await port.start((chunk) => repl.feed(chunk));
    await enterRaw(repl, { fast: true });
    await expect(writeCameraFile(repl, "/flash/bridge.py", bridge, true)).rejects.toThrow(/bridge\.py/);
    expect(port.files.get("/flash/bridge.py")).toBe("BRIDGE_VERSION = 23\n# kept\n");
    expect(port.files.has("/flash/bridge.py.rdpart")).toBe(false);
  }, 40000);

  it("writes the full bridge and reads every byte back", async () => {
    const port = new MockCameraPort("print('stock main')\n");
    const repl = new RawRepl(port);
    await port.start((chunk) => repl.feed(chunk));
    await enterRaw(repl, { fast: true });
    await writeCameraFile(repl, "/flash/bridge.py", bridge, true);
    const checked = await verifyCameraFile(repl, "/flash/bridge.py", bridge, true);
    expect(port.files.get("/flash/bridge.py")).toBe(bridge);
    expect(checked.size).toBe(new TextEncoder().encode(bridge).length);
    expect(checked.hash).toBe(fnv1a(bridge));
  }, 40000);

  it("repairs a 96-byte bridge, a missing AI module, and outdated link files before writing the version", async () => {
    const port = new MockCameraPort("# stock camera stream\n", true, "/flash");
    port.startRaw = true;
    port.files.set("/flash/boot.py", stockBoot);
    port.files.delete("/flash/main.py");
    port.files.set("/flash/bridge.py", bridge.slice(0, CAMERA_CHUNK_BYTES));
    port.files.set("/flash/rd_version", "23\n");
    port.files.set("/flash/rd_file.py", "# old file relay\n");
    port.files.set("/flash/rd_link.py", "# old link\n");
    port.files.delete("/flash/rd_ai.py");
    saveOriginalStockBackup({
      root: "/flash",
      files: [{ path: "/flash/boot.py", text: stockBoot }],
      mainText: null,
      bootText: stockBoot,
    });
    let bridgeWhenVersionWritten = 0;
    let written = "";
    const watched: BytePort & { paceMs: number } = {
      paceMs: 0,
      start: (onChunk) => port.start(onChunk),
      close: () => port.close(),
      setBaud: (baud) => port.setBaud(baud),
      write: async (data) => {
        written += Buffer.from(data).toString("latin1");
        if (!bridgeWhenVersionWritten && /rd_version(?:\.rdpart)?['"],\s*'wb'/.test(written)) {
          bridgeWhenVersionWritten = new TextEncoder().encode(port.files.get("/flash/bridge.py") || "").length;
        }
        return port.write(data);
      },
    };
    useCameraInstallPort(watched, { label: "Mock camera HUECAM", mock: true });
    await connectCameraInstallOnPort(watched, { label: "Mock camera HUECAM", mock: true }, () => undefined);
    const before = await inspectInstalledCamera(() => undefined, true);
    expect(before.filesCurrent).toBe(false);
    expect(before.stampVersion).toBe(23);
    const installed = await installCameraBridge(() => undefined, true);
    expect(installed.version).toBe(CAMERA_BRIDGE_VERSION);
    for (const name of names) {
      const expected = bundled(name);
      expect(port.files.get(`/flash/${name}`)).toBe(expected);
      expect(new TextEncoder().encode(port.files.get(`/flash/${name}`) || "").length).toBe(new TextEncoder().encode(expected).length);
    }
    expect(port.files.get("/flash/rd_version")).toBe(`${CAMERA_BRIDGE_VERSION}\n`);
    expect(bridgeWhenVersionWritten).toBe(new TextEncoder().encode(bridge).length);
    const after = await inspectInstalledCamera(() => undefined, true);
    expect(after.filesCurrent).toBe(true);
  }, 90000);

  it("rewrites a truncated bridge even when the version stamp already says the files are current", async () => {
    const port = new MockCameraPort("# stock camera stream\n", true, "/flash");
    port.startRaw = true;
    port.files.set("/flash/boot.py", stockBoot);
    port.files.delete("/flash/main.py");
    for (const name of names) port.files.set(`/flash/${name}`, bundled(name));
    port.files.set("/flash/bridge.py", bridge.slice(0, CAMERA_CHUNK_BYTES));
    port.files.set("/flash/rd_version", `${CAMERA_BRIDGE_VERSION}\n`);
    saveOriginalStockBackup({
      root: "/flash",
      files: [{ path: "/flash/boot.py", text: stockBoot }],
      mainText: null,
      bootText: stockBoot,
    });
    useCameraInstallPort(port, { label: "Mock camera HUECAM", mock: true });
    await connectCameraInstallOnPort(port, { label: "Mock camera HUECAM", mock: true }, () => undefined);
    const before = await inspectInstalledCamera(() => undefined, true);
    expect(before.filesCurrent).toBe(false);
    await installCameraBridge(() => undefined, true);
    expect(port.files.get("/flash/bridge.py")).toBe(bridge);
    expect(port.files.get("/flash/rd_version")).toBe(`${CAMERA_BRIDGE_VERSION}\n`);
  }, 90000);
});
