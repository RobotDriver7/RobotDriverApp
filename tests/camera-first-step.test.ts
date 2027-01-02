import { describe, expect, it } from "vitest";
import { runCameraFirstStep } from "../src/lib/camera-first-step";
import { cameraReplEcho, cameraScriptHeard, stockHomeHeard } from "../src/lib/camera-wait";
import { cameraBootNeedsHeal } from "../src/lib/camera-boot";

const stockHome = "init i2c:2 freq:100000 [CANMV]: find ov2640 [CANMV]: find ov sensor None viewPage - switch_view 2 <Div object at 8021e100>";

describe("camera first step from the fix-19 log", () => {
  it("treats stock HUENIT home output as home, and an echoed CAMPING as a live REPL", () => {
    expect(stockHomeHeard(stockHome)).toBe(true);
    expect(cameraScriptHeard(stockHome)).toBeNull();
    expect(cameraReplEcho("CAMPING")).toBe(true);
    expect(cameraReplEcho("CA")).toBe(false);
    expect(cameraScriptHeard("CAMPING")).toBeNull();
    expect(cameraScriptHeard("CAMPING 1")).toBeNull();
    expect(cameraScriptHeard("CAMPONG 1 v18")?.version).toBe(18);
  });

  it("probes first, then enters the REPL, and does not need the arm", async () => {
    const order: string[] = [];
    const result = await runCameraFirstStep({
      attempts: 3,
      probe: async (attempt) => {
        order.push(`probe ${attempt}`);
        return null;
      },
      repl: async (attempt) => {
        order.push(`repl ${attempt}`);
        if (attempt < 2) throw new Error("USB serial is closed.");
        return true;
      },
    });
    expect(result.kind).toBe("repl");
    expect(order.slice(0, 3)).toEqual(["probe 1", "probe 2", "probe 3"]);
    expect(order).toContain("repl 2");
    expect(order.join(" ")).not.toMatch(/arm/i);
  });

  it("asks for a boot repair when the launcher is missing or the pending flag is stale", () => {
    expect(cameraBootNeedsHeal("stock boot only", false)).toBe(true);
    expect(cameraBootNeedsHeal("stock\n# RobotDriver camera boot\n", false)).toBe(true);
    expect(cameraBootNeedsHeal("# RobotDriver camera boot\nstock\n", true)).toBe(true);
    expect(cameraBootNeedsHeal("# RobotDriver camera boot\n_thread.start_new_thread\n", false)).toBe(true);
    expect(cameraBootNeedsHeal("# RobotDriver camera boot\n_thread.start_new_thread\ntime.sleep(12)\nlaunch-auto-nothread\nlaunch-auto-retry\nCAMSTART\n_rd_button_down\nlaunch-auto-button\nseen_up\nstock\n", false)).toBe(false);
    expect(cameraBootNeedsHeal("# RobotDriver camera boot\n_thread.start_new_thread\ntime.sleep(12)\nlaunch-auto-nothread\nlaunch-auto-retry\nCAMSTART\nstock\n", false)).toBe(true);
    expect(cameraBootNeedsHeal("# RobotDriver camera boot\n_thread.start_new_thread\ntime.sleep(12)\nlaunch-auto-nothread\nStay on stock home this boot\nstock\n", false)).toBe(true);
    expect(cameraBootNeedsHeal("# RobotDriver camera boot\nFirmware then runs main.py\n", false)).toBe(true);
  });
});
