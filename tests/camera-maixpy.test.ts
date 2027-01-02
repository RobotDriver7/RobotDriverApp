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
    const linkPy = readFileSync(new URL("../public/camera/rd_link.py", import.meta.url), "utf8");
    expect(linkPy).toMatch(/M400/);
    expect(linkPy).toMatch(/arm_reply_ok/);
    expect(linkPy).toMatch(/watchdog/);
    expect(linkPy).toMatch(/machine\.reset/);
    expect(linkPy).not.toMatch(/rd_session_stock/);
    expect(bridge).toMatch(/rd_link/);
  });

  it("reads MaixPy 0.5 touch status and keeps the raw panel point", () => {
    expect(menu).toMatch(/touchscreen as ts/);
    expect(menu).toMatch(/ts\.init\(\)/);
    expect(menu).toMatch(/STATUS_PRESS/);
    expect(menu).toMatch(/STATUS_RELEASE/);
    expect(menu).toMatch(/return x, y/);
    expect(menu).not.toMatch(/319 - int\(x\)/);
    expect(menu).not.toMatch(/239 - int\(y\)/);
    expect(menu).toMatch(/Link: Phone USB, last msg /);
    expect(menu).toMatch(/Link: Arm \(UART\)/);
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
    const loop = execFileSync("python3", ["tests/maixpy_loop_mock.py"], { encoding: "utf8" });
    expect(loop).toMatch(/loop heap flat/);
    const guard = execFileSync("python3", ["tests/maixpy_main_guard_mock.py"], { encoding: "utf8" });
    expect(guard).toMatch(/main guard ok/);
    const link = execFileSync("python3", ["tests/maixpy_link_mock.py"], { encoding: "utf8" });
    expect(link).toMatch(/arm link ok/);
    expect(bridge).toMatch(/read_chunk/);
    expect(bridge).not.toMatch(/buf \+=/);
    expect(bridge).toMatch(/release_for_capture/);
    expect(bridge).toMatch(/CAMREPL/);
    expect(bridge).toMatch(/ERR/);
    expect(bridge).toMatch(/rd_heap/);
    const lcd = readFileSync(new URL("../public/camera/rd_lcd.py", import.meta.url), "utf8");
    expect(lcd).toMatch(/set_framesize\(sensor\.QVGA\)/);
    expect(lcd).toMatch(/sensor\.reset\(\)/);
    expect(lcd).not.toMatch(/dual_buff/);
  });

  it("logs GC heap and system heap without changing freq.conf", () => {
    const heap = readFileSync(new URL("../public/camera/rd_heap.py", import.meta.url), "utf8");
    const boot = readFileSync(new URL("../public/camera/boot.py", import.meta.url), "utf8");
    expect(heap).toMatch(/gc\.mem_free/);
    expect(heap).toMatch(/heap_free/);
    expect(heap).toMatch(/gc_heap_size\(\)/);
    expect(heap).toMatch(/freq\.conf\.bak/);
    expect(heap).not.toMatch(/gc_heap_size\([^)]/);
    const main = readFileSync(new URL("../public/camera/main.py", import.meta.url), "utf8");
    expect(boot).toMatch(/CanMV runs this file on a normal boot/);
    expect(main).toMatch(/launch-boot/);
    expect(boot).toMatch(/led\.py/);
    expect(boot).not.toMatch(/gc_heap_size\(/);
    expect(main).not.toMatch(/gc_heap_size\(/);
  });
});
