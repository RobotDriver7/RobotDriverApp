import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CAMERA_BOOT_APPEND_MARK, cameraBootNeedsHeal, cameraBootStartsRobotDriver } from "../src/lib/camera-boot";

const install = readFileSync(new URL("../src/lib/camera-install.ts", import.meta.url), "utf8");
const main = readFileSync(new URL("../public/camera/main.py", import.meta.url), "utf8");
const boot = readFileSync(new URL("../public/camera/boot.py", import.meta.url), "utf8");

describe("RobotDriver CanMV boot", () => {
  it("starts main.py directly from boot.py and does not reinstall HUENIT startup", () => {
    expect(boot).toMatch(new RegExp(CAMERA_BOOT_APPEND_MARK));
    expect(boot).toMatch(/exec\(src\)/);
    expect(boot).toMatch(/\/flash\/main\.py/);
    expect(boot).toMatch(/led\.py/);
    expect(boot).not.toMatch(/rd_huenit_once/);
    expect(boot).not.toMatch(/_boot_huenitOS/);
    expect(boot).not.toMatch(/time\.sleep\(12\)/);
    expect(boot).not.toMatch(/MODE_PERIODIC/);
    expect(boot).not.toMatch(/UART2/);
    expect(cameraBootStartsRobotDriver(boot)).toBe(true);
    expect(cameraBootNeedsHeal("repl = 1\n# stock boot\n", false)).toBe(true);
    expect(cameraBootNeedsHeal(boot, false)).toBe(false);
    expect(install).toMatch(/Writing the RobotDriver power-up boot/);
    expect(install).toMatch(/removeCameraFile\(.*CAMERA_HUENIT_BOOT_NAME/);
    expect(install).not.toMatch(/loadCameraText\("\/camera\/_boot_huenitOS\.py"\)/);
    expect(install).not.toMatch(/Writing the HUENIT boot override/);
    expect(install).toMatch(/keepCameraLedFile/);
    expect(install).toMatch(/CanMV starts RobotDriver from boot\.py/);
    expect(main).toMatch(/launch-boot/);
    expect(main).not.toMatch(/rd_huenit_once/);
    const setup = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
    expect(setup).toMatch(/Installed, launch sent/);
    expect(setup).toMatch(/checkCameraReplyInBackground/);
    expect(setup).not.toMatch(/await waitForScriptOrRelaunch/);
  });

  it("keeps restore on the phone and does not rewrite boot from the camera menu", () => {
    const menu = readFileSync(new URL("../public/camera/menu.py", import.meta.url), "utf8");
    expect(menu).toMatch(/Restore original camera/);
    expect(menu).not.toMatch(/rd_huenit_once/);
    expect(menu).not.toMatch(/Hold unlabeled button 2 seconds/);
    const setup = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
    expect(setup).toMatch(/USB main.py after install/);
  });
});
