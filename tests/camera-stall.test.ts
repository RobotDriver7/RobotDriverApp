import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { BytePort } from "../src/lib/bytes";
import { waitForCameraScriptPassive } from "../src/lib/camera-wait";

const install = readFileSync(new URL("../src/lib/camera-install.ts", import.meta.url), "utf8");
const menu = readFileSync(new URL("../public/camera/menu.py", import.meta.url), "utf8");
const bridge = readFileSync(new URL("../public/camera/bridge.py", import.meta.url), "utf8");
const boot = readFileSync(new URL("../public/camera/boot.py", import.meta.url), "utf8");
const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");

class ScriptPort implements BytePort {
  writes: string[] = [];
  private onChunk: ((chunk: Uint8Array) => void) | null = null;

  async start(onChunk: (chunk: Uint8Array) => void): Promise<void> {
    this.onChunk = onChunk;
    this.emit("init i2c:2 freq:100000 [CANMV]: find ov2640 viewPage - switch_view 2\n");
  }

  async write(data: Uint8Array): Promise<void> {
    const text = new TextDecoder().decode(data);
    this.writes.push(text);
    if (text.includes("CAMPING")) {
      this.emit("CAMPING 1\n");
      this.emit("CAMPONG 1 v19\n");
    }
  }

  async close(): Promise<void> {}

  private emit(text: string): void {
    this.onChunk?.(new TextEncoder().encode(text));
  }
}

describe("camera script wait stall", () => {
  it("keeps probing through stock text and an echoed CAMPING, then accepts the real reply", async () => {
    const port = new ScriptPort();
    const logs: string[] = [];
    const hit = await waitForCameraScriptPassive({
      open: async () => ({ port, close: () => port.close() }),
      timeoutMs: 1500,
      sliceMs: 40,
      rounds: 1,
      abortOnStockHome: false,
      onLog: (line) => logs.push(line),
    });
    expect(hit.line).toMatch(/CAMPONG 1 v19/);
    expect(port.writes.some((line) => line.includes("CAMPING"))).toBe(true);
    expect(logs.some((line) => /viewPage|CAMPONG 1 v19/.test(line))).toBe(true);
  });

  it("does not interrupt the script that setup just started", () => {
    expect(install).toMatch(/disconnectCameraInstall\(false\)/);
    expect(install).toMatch(/machine\.reset/);
    expect(install).toMatch(/relaunchCameraScript/);
    expect(main).toMatch(/Installed, launch sent/);
    expect(main).not.toMatch(/Waiting for the camera script/);
  });

  it("shows the link mode, a taller Back button, and dim eyes after idle", () => {
    expect(menu).toMatch(/BACK_BOX = \(208, 2, 96, 52\)/);
    expect(menu).toMatch(/Link: Phone USB, last msg /);
    expect(bridge).toMatch(/idle_ms\(\)/);
    expect(bridge).toMatch(/0\.2 if idle >= 30000/);
    expect(menu).toMatch(/led\.setColor\(i, 180, 0, 0\)/);
  });

  it("launches the script on arm power with no phone attached", () => {
    expect(boot).not.toMatch(/CAMPING/);
    expect(boot).toMatch(/CanMV runs this file on a normal boot/);
    expect(boot).toMatch(/starts RobotDriver directly/);
    expect(boot).not.toMatch(/time\.sleep\(12\)/);
    expect(boot).toMatch(/exec\(src\)/);
    expect(boot).not.toMatch(/rd_huenit_once/);
    expect(boot).not.toMatch(/Stay on stock home this boot/);
    expect(boot).toMatch(/main\.py/);
    expect(bridge).toMatch(/UART1/);
    expect(bridge).toMatch(/menu\.boot\(u\)/);
    expect(menu).toMatch(/Link: Arm \(UART\)/);
  });
});
