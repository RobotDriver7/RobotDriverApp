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
    expect(append).toMatch(/time\.sleep\(2\)/);
    expect(append).not.toMatch(/start_new_thread/);
    expect(append).toMatch(/Stock HUENIT stays stopped/);
    expect(append).toMatch(/launch-auto/);
    expect(append).toMatch(/rd_auto_pending/);
    expect(append).toMatch(/launch-auto-fallback/);
    expect(append).toMatch(/rd_session_stock/);
    const schedule = append.slice(append.indexOf("def _rd_schedule"));
    expect(schedule.indexOf("time.sleep(2)")).toBeLessThan(schedule.indexOf("_rd_start_main()"));
    expect(install).toMatch(/cameraBootWithAutoLaunch/);
    expect(install).toMatch(/rd_boot_append\.py/);
    expect(install).not.toMatch(/Restoring stock boot\.py so the camera opens HUENIT home/);
    expect(main).toMatch(/launch-manual/);
    expect(main).toMatch(/rd_auto_pending/);
  });

  it("falls back when the previous auto start never became ready", () => {
    expect(append).toMatch(/Stay on stock home this boot/);
    expect(append).toMatch(/_rd_remove\("\/flash\/rd_auto_pending"\)/);
  });
});
