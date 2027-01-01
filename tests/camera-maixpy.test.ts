import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cameraSnapshotScript } from "../src/lib/camera-install";

const bridge = readFileSync(new URL("../public/camera/bridge.py", import.meta.url), "utf8");
const menu = readFileSync(new URL("../public/camera/menu.py", import.meta.url), "utf8");

describe("MaixPy camera scripts", () => {
  it("does not call len() on a compressed Image", () => {
    const script = cameraSnapshotScript();
    expect(script).toMatch(/rd\.jpg/);
    expect(script).not.toMatch(/to_bytes/);
    expect(script).not.toMatch(/len\(jpg\)/);
    expect(bridge).not.toMatch(/to_bytes/);
    expect(bridge).toMatch(/rd\.jpg/);
    expect(bridge).not.toMatch(/len\(img\)/);
  });

  it("listens for phone USB commands on the REPL serial", () => {
    expect(bridge).toMatch(/UART\.repl_uart/);
    expect(bridge).toMatch(/CAMPING/);
    expect(bridge).toMatch(/CAMSNAP/);
  });

  it("reads MaixPy 0.5 touch status and maps the 180 degree panel", () => {
    expect(menu).toMatch(/touchscreen as ts/);
    expect(menu).toMatch(/ts\.init\(\)/);
    expect(menu).toMatch(/STATUS_PRESS/);
    expect(menu).toMatch(/STATUS_RELEASE/);
    expect(menu).toMatch(/319 - int\(x\)/);
    expect(menu).toMatch(/239 - int\(y\)/);
    expect(menu).not.toMatch(/TOUCH_BEGIN/);
    expect(menu).toMatch(/led\.setColor\(i, 180, 0, 0\)/);
    expect(menu).toMatch(/draw_circle/);
    expect(menu).toMatch(/"Back"/);
    expect(menu).toMatch(/LEFT = 20/);
  });

  it("keeps the snapshot under the K210 heap budget", () => {
    const output = execFileSync("python3", ["tests/maixpy_heap_mock.py"], { encoding: "utf8" });
    expect(output).toMatch(/heap budget ok/);
    const stages = execFileSync("python3", ["tests/maixpy_stages_mock.py"], { encoding: "utf8" });
    expect(stages).toMatch(/stages ok/);
    expect(bridge).toMatch(/release_for_capture/);
    expect(bridge).toMatch(/CAMREPL/);
    expect(bridge).toMatch(/ERR/);
  });
});
