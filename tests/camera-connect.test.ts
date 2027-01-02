import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CAMERA_BRIDGE_VERSION } from "../src/lib/camera-bridge";
import { cameraConnectFailure, planCameraConnect } from "../src/lib/camera-connect";
import { completeOriginalBootBackup, memoryBackupStore, readOriginalStockBackup, saveOriginalStockBackup } from "../src/lib/camera-backup";

const boot = readFileSync(new URL("../public/camera/boot.py", import.meta.url), "utf8");
const bridge = readFileSync(new URL("../public/camera/bridge.py", import.meta.url), "utf8");
const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
const install = readFileSync(new URL("../src/lib/camera-install.ts", import.meta.url), "utf8");

describe("camera connect flow", () => {
  it("skips install when the running script already reports the current version", () => {
    expect(planCameraConnect({ pingVersion: CAMERA_BRIDGE_VERSION, fileVersion: null })).toBe("install");
    expect(planCameraConnect({ pingVersion: CAMERA_BRIDGE_VERSION, fileVersion: CAMERA_BRIDGE_VERSION, filesCurrent: true })).toBe("skip-install");
    expect(planCameraConnect({ pingVersion: CAMERA_BRIDGE_VERSION, fileVersion: 22, filesCurrent: false })).toBe("install");
    expect(planCameraConnect({ pingVersion: null, fileVersion: CAMERA_BRIDGE_VERSION, filesCurrent: true })).toBe("start-only");
    expect(planCameraConnect({ pingVersion: null, fileVersion: CAMERA_BRIDGE_VERSION - 1 })).toBe("install");
    expect(planCameraConnect({ pingVersion: null, fileVersion: 22, filesCurrent: false })).toBe("install");
    expect(planCameraConnect({ pingVersion: null, fileVersion: 0 })).toBe("install");
  });

  it("names the failed step in plain words", () => {
    expect(cameraConnectFailure("Wait for the camera script", "No CAMPONG reply arrived.")).toBe(
      "Wait for the camera script failed. No CAMPONG reply arrived.",
    );
  });

  it("finishes setup when the camera script answers", () => {
    expect(main).toMatch(/Camera files read back/);
    expect(main).toMatch(/trySoftwareCameraLaunch/);
    expect(bridge).toMatch(/CAMCOUNT/);
    expect(bridge).toMatch(/show_countdown/);
    expect(bridge).toMatch(/rd_crash\.txt/);
    expect(bridge).toMatch(/CAMLOG/);
    expect(bridge).toMatch(/CAMREPL/);
    expect(readFileSync(new URL("../public/camera/rd_lcd.py", import.meta.url), "utf8")).toMatch(/set_framesize\(sensor\.QVGA\)/);
    expect(bridge).not.toMatch(/resize\(160, 120\)/);
    expect(bridge).not.toMatch(/quality=60/);
    const menu = readFileSync(new URL("../public/camera/menu.py", import.meta.url), "utf8");
    expect(menu).toMatch(/show_error/);
    expect(menu).toMatch(/gc\.collect/);
    expect(boot).toMatch(/CanMV runs this file on a normal boot/);
  });

  it("does not reset the camera during install or restore", () => {
    expect(install).not.toMatch(/softResetCamera\(active/);
    expect(install).toMatch(/original boot\.py/i);
    expect(boot).toMatch(/CanMV runs this file on a normal boot/);
    expect(boot).toMatch(/main\.py/);
    const main = readFileSync(new URL("../public/camera/main.py", import.meta.url), "utf8");
    expect(main).toMatch(/launch-boot/);
    expect(install).toMatch(/Writing the RobotDriver power-up boot/);
    expect(install).not.toMatch(/Writing the camera boot launcher/);
    const menu = readFileSync(new URL("../public/camera/menu.py", import.meta.url), "utf8");
    expect(menu).toMatch(/Restore original camera/);
    expect(menu).not.toMatch(/rd_huenit_once/);
    expect(menu).not.toMatch(/twice/);
    expect(menu).not.toMatch(/open\([^\)]*boot\.py/);
  });

  it("fills a missing boot.py backup once and then leaves it unchanged", () => {
    const data = new Map<string, string>();
    const target = {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => {
        data.set(key, value);
      },
    };
    saveOriginalStockBackup({
      root: "/flash",
      files: [{ path: "/flash/boot.py", text: "" }],
      mainText: null,
      bootText: "",
    }, target);
    const filled = completeOriginalBootBackup("# stock boot\n", target);
    expect(filled?.bootText).toBe("# stock boot\n");
    const again = completeOriginalBootBackup("# other boot\n", target);
    expect(again?.bootText).toBe("# stock boot\n");
    expect(readOriginalStockBackup(target)?.bootText).toBe("# stock boot\n");
  });
});
