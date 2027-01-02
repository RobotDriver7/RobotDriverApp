import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  backupCameraMain,
  cameraInstallWroteFiles,
  connectCameraInstallOnPort,
  disconnectCameraInstall,
  inspectInstalledCamera,
  installCameraBridge,
  useCameraInstallPort,
} from "../src/lib/camera-install";
import { RAW_REENTER_COMMAND, RawRepl, ensureRawRepl } from "../src/lib/camera-repl";
import { MockCameraPort } from "../src/lib/mock-camera";
import type { BytePort } from "../src/lib/bytes";
import { friendlyUserStatus } from "../src/lib/advanced";

const stockBoot = readFileSync(new URL("../public/camera/stock-original/community-demo/boot.py", import.meta.url), "utf8");
const mainPy = readFileSync(new URL("../public/camera/main.py", import.meta.url), "utf8");
const lcdPy = readFileSync(new URL("../public/camera/rd_lcd.py", import.meta.url), "utf8");
const bridgePy = readFileSync(new URL("../public/camera/bridge.py", import.meta.url), "utf8");
const menuPy = readFileSync(new URL("../public/camera/menu.py", import.meta.url), "utf8");
const setup = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");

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

function ownerPort(): MockCameraPort {
  const port = new MockCameraPort("# unused\n", true, "/flash");
  port.files.set("/flash/boot.py", stockBoot);
  port.files.delete("/flash/main.py");
  for (const name of ["freq.conf", "RobotData.json", "HuenitDatainfo.json", "RobotDatainfo.json", "model_info.json", "camOption.json"]) {
    port.files.set(`/flash/${name}`, "{}\n");
  }
  return port;
}

class RecordingPort implements BytePort {
  readonly writes: string[] = [];
  readonly paceMs = 0;
  constructor(readonly inner: MockCameraPort) {}
  get files() { return this.inner.files; }
  start(onChunk: (chunk: Uint8Array) => void) { return this.inner.start(onChunk); }
  async write(data: Uint8Array) {
    this.writes.push(Buffer.from(data).toString("latin1"));
    return this.inner.write(data);
  }
  close() { return this.inner.close(); }
  setBaud(baud: number) { return this.inner.setBaud(baud); }
  setSignals(signals: { dataTerminalReady?: boolean; requestToSend?: boolean }) { return this.inner.setSignals(signals); }
}

class RebootOnCtrlC implements BytePort {
  readonly writes: string[] = [];
  readonly paceMs = 0;
  private onChunk: ((chunk: Uint8Array) => void) | null = null;
  private armed = false;
  constructor(readonly inner: MockCameraPort) {}
  get files() { return this.inner.files; }
  async start(onChunk: (chunk: Uint8Array) => void) {
    this.onChunk = onChunk;
    await this.inner.start((chunk) => this.onChunk?.(chunk));
  }
  arm() { this.armed = true; }
  async write(data: Uint8Array) {
    const text = Buffer.from(data).toString("latin1");
    this.writes.push(text);
    if (this.armed && (text.includes("\x03") || text.includes("\x01") || text.includes("\x02"))) {
      if (text.includes("\x03")) {
        const reboot = "KeyboardInterrupt:\r\nMicroPython v2.0.36 on 2025-06-26; Huenit_Board with kendryte-k210\r\n>>> \r\n[CanMV]: soft reboot\r\n[HUENIT] init end\r\ninit i2c:2 freq:100000\r\n";
        this.onChunk?.(Uint8Array.from(reboot, (char) => char.charCodeAt(0)));
      }
      return;
    }
    await this.inner.write(data);
  }
  close() { return this.inner.close(); }
}

describe("camera install raw REPL", () => {
  beforeEach(() => stubs());
  afterEach(async () => {
    await disconnectCameraInstall();
    useCameraInstallPort(null);
  });

  it("does not interrupt again when backup already left raw REPL open", async () => {
    const port = new RecordingPort(ownerPort());
    useCameraInstallPort(port, { label: "Owner mock", mock: true });
    await connectCameraInstallOnPort(port, { label: "Owner mock", mock: true }, () => undefined);
    await inspectInstalledCamera(() => undefined, true);
    await backupCameraMain(() => undefined, true);
    const before = port.writes.length;
    const installed = await installCameraBridge(() => undefined, true);
    expect(installed.version).toBe(30);
    const installWrites = port.writes.slice(before);
    expect(installWrites.some((chunk) => chunk === "\x02" || chunk === "\x03\x03" || chunk === "\x01")).toBe(false);
    expect(cameraInstallWroteFiles()).toBe(true);
  }, 60000);

  it("reports the exact re-entry command when Ctrl-C soft-reboots the owner camera", async () => {
    const inner = ownerPort();
    inner.startRaw = true;
    const port = new RebootOnCtrlC(inner);
    const repl = new RawRepl(port);
    await port.start((chunk) => repl.feed(chunk));
    port.arm();
    let message = "";
    try {
      await ensureRawRepl(repl);
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toMatch(/Camera did not answer "raw REPL"/);
    expect(message).toMatch(new RegExp(`Command: ${RAW_REENTER_COMMAND.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
    expect(message).toMatch(/Camera said:/);
    expect(message).toMatch(/KeyboardInterrupt|soft reboot|HUENIT/);
    expect(port.writes.join("")).toMatch(/\x02/);
    expect(port.writes.join("")).toMatch(/\x03/);
    expect(port.writes.join("")).toMatch(/\x01/);
    expect(friendlyUserStatus(message)).toBe(message.replace(/\s+/g, " ").trim());
  }, 25000);

  it("leaves the camera on stock and shows the LCD error path when install fails", () => {
    expect(setup).toMatch(/cameraInstallWroteFiles\(\)/);
    expect(setup).toMatch(/No camera file was written. The camera was left to return to the stock screen/);
    expect(setup).toMatch(/Stock camera software was restored so the screen does not stay white/);
    expect(mainPy).toMatch(/Camera error/);
    expect(mainPy).not.toMatch(/rd_huenit_once/);
    expect(mainPy).toMatch(/rd_lcd\.error/);
    expect(lcdPy).toMatch(/Restart the camera/);
    expect(lcdPy).toMatch(/fm\.register\(36/);
    expect(bridgePy).toMatch(/menu\.show_error/);
    expect(menuPy).toMatch(/Camera error/);
    expect(menuPy).toMatch(/def _blank\(/);
    expect(menuPy).toMatch(/img\.draw_rectangle\(0, 0, W, H, color=BG, fill=True\)/);
    const install = readFileSync(new URL("../src/lib/camera-install.ts", import.meta.url), "utf8");
    expect(install).toMatch(/verifyCameraFile/);
    expect(install).toMatch(/confirmCameraFilesPersisted/);
  });
});
