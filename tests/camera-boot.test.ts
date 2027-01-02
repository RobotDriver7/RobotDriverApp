import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CAMERA_BOOT_APPEND_MARK, cameraBootWithAutoLaunch } from "../src/lib/camera-boot";

const install = readFileSync(new URL("../src/lib/camera-install.ts", import.meta.url), "utf8");
const main = readFileSync(new URL("../public/camera/main.py", import.meta.url), "utf8");
const append = readFileSync(new URL("../public/camera/rd_boot_append.py", import.meta.url), "utf8");

describe("delayed camera auto launch", () => {
  it("starts the delayed launcher before the stock boot text", () => {
    const stock = "repl = UART.repl_uart()\nrepl.init(1500000)\n";
    const boot = cameraBootWithAutoLaunch(stock, append);
    expect(boot.startsWith(append.trim().slice(0, 24))).toBe(true);
    expect(boot.indexOf(stock.trim())).toBeGreaterThan(boot.indexOf(CAMERA_BOOT_APPEND_MARK));
    expect(append).toMatch(/time\.sleep\(12\)/);
    expect(append).toMatch(/start_new_thread/);
    expect(append).toMatch(/exec\(src\)/);
    const later = append.slice(append.indexOf("def _rd_later"));
    expect(later.indexOf("time.sleep(12)")).toBeLessThan(later.indexOf("_rd_start_main()"));
    expect(append).toMatch(/launch-auto/);
    expect(append).toMatch(/rd_auto_pending/);
    expect(append).toMatch(/launch-auto-retry/);
    expect(append).toMatch(/CAMSTART/);
    expect(append).toMatch(/rd_session_stock/);
    expect(install).toMatch(/cameraBootWithAutoLaunch/);
    expect(install).toMatch(/rd_boot_append\.py/);
    expect(install).not.toMatch(/Restoring stock boot\.py so the camera opens HUENIT home/);
    expect(main).toMatch(/launch-manual/);
    expect(main).toMatch(/rd_auto_pending/);
    const setup = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
    expect(setup).toMatch(/Installed, launch sent/);
    expect(setup).toMatch(/checkCameraReplyInBackground/);
    expect(setup).not.toMatch(/await waitForScriptOrRelaunch/);
    expect(append).toMatch(/launch-auto-nothread/);
  });

  it("retries when the previous auto start never became ready", () => {
    expect(append).toMatch(/Retry on this boot/);
    expect(append).not.toMatch(/Stay on stock home this boot/);
    expect(append).toMatch(/_rd_remove\("\/flash\/rd_auto_pending"\)/);
    expect(append).toMatch(/_rd_button_down/);
    expect(append).toMatch(/launch-auto-button/);
    expect(append).toMatch(/seen_up/);
    expect(append).toMatch(/time\.sleep\(12\)/);
    const setup = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
    expect(setup).toMatch(/CAMERA_START_COMMAND/);
    expect(setup).toMatch(/relaunchCameraThroughArm/);
    expect(setup).toMatch(/CAMSTART/);
  });
});
