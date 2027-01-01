import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CAMERA_PHONE_HEARTBEAT, CAMERA_PHONE_HEARTBEAT_MS, cameraPhoneLinkStatus } from "../src/lib/camera-phone-link";

const bridge = readFileSync(new URL("../public/camera/bridge.py", import.meta.url), "utf8");
const menu = readFileSync(new URL("../public/camera/menu.py", import.meta.url), "utf8");
const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");

describe("camera phone link", () => {
  it("marks the phone connected from a recent CAMPING heartbeat", () => {
    expect(CAMERA_PHONE_HEARTBEAT).toBe("CAMPING 1\n");
    expect(CAMERA_PHONE_HEARTBEAT_MS).toBe(2000);
    expect(cameraPhoneLinkStatus(null, 1000)).toEqual({ connected: false, label: "Phone: not connected" });
    expect(cameraPhoneLinkStatus(1000, 2500)).toEqual({ connected: true, label: "Phone: connected" });
    expect(cameraPhoneLinkStatus(1000, 8000).connected).toBe(false);
    expect(bridge).toMatch(/phone_seen_ms = time\.ticks_ms\(\)/);
    expect(bridge).toMatch(/phone=phone_on/);
    expect(menu).toMatch(/Link: Phone USB, last msg /);
    expect(menu).toMatch(/Link: Arm \(UART\)/);
    expect(menu).toMatch(/Link: Standalone - waiting for phone or arm/);
    expect(menu).not.toMatch(/Phone: not connected/);
    expect(main).toMatch(/startCameraPhoneHeartbeat/);
  });
});
