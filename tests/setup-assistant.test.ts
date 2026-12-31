import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CAMERA_BRIDGE_VERSION } from "../src/lib/camera-bridge";
import {
  armSelfTestCommands,
  cameraNeedsUpdate,
  reachCheckSummary,
  selfTestStayedOnZ,
} from "../src/lib/setup-assistant";
import { usbRole } from "../src/lib/usb-role";
import { GUIDED_PROJECTS, TOOL_CARDS } from "../src/lib/tools-catalog";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const manifest = readFileSync(new URL("../android/app/src/main/AndroidManifest.xml", import.meta.url), "utf8");
const filter = readFileSync(new URL("../android/app/src/main/res/xml/device_filter.xml", import.meta.url), "utf8");

describe("plug and go setup", () => {
  it("identifies the camera by product string and treats other HUENIT USB as the arm", () => {
    expect(usbRole({ productName: "HUENIT_HUECAM", serialNumber: "D30GQOJQ_HUECAM" })).toBe("camera");
    expect(usbRole({ productName: "HUENIT_HUEARM", serialNumber: "ABC" })).toBe("arm");
    expect(usbRole({ productName: "FTDI", serialNumber: "OTHER" })).toBe("arm");
    expect(usbRole({ serialNumber: "D30GQOJQ_HUECAM" })).toBe("camera");
  });

  it("asks for a camera update unless the installed bridge matches the bundled version", () => {
    expect(cameraNeedsUpdate(0)).toBe(true);
    expect(cameraNeedsUpdate(CAMERA_BRIDGE_VERSION - 1)).toBe(true);
    expect(cameraNeedsUpdate(CAMERA_BRIDGE_VERSION)).toBe(false);
  });

  it("keeps the arm self-test on Z and never sends G28 or an XY word", () => {
    const lines = armSelfTestCommands({ x: 0, y: 180, z: 30 });
    expect(lines).toEqual(["G90", "G21", "G1 Z35 F90", "M400", "G1 Z30 F90", "M400"]);
    expect(lines.join(" ")).not.toMatch(/G28|\b[XY]/);
    expect(selfTestStayedOnZ({ x: 0.1, y: 180, z: 30 }, { x: 0.2, y: 180.1, z: 30 })).toBe(true);
    expect(selfTestStayedOnZ({ x: 0, y: 180, z: 30 }, { x: 4, y: 180, z: 30 })).toBe(false);
    expect(reachCheckSummary("FIRMWARE_NAME:Marlin HUENIT")).toMatch(/reach table/i);
  });

  it("ships the assistant sheet, guided project, and Android USB attach filter", () => {
    expect(html).toMatch(/id="plug-sheet"/);
    expect(html).toMatch(/Install update/);
    expect(html).toMatch(/Confirm Z self-test/);
    expect(html).toMatch(/Setup assistant/);
    expect(TOOL_CARDS.some((card) => card.id === "assistant")).toBe(true);
    expect(GUIDED_PROJECTS.some((project) => project.id === "plug-and-go")).toBe(true);
    expect(manifest).toMatch(/USB_DEVICE_ATTACHED/);
    expect(manifest).toMatch(/device_filter/);
    expect(filter).toMatch(/vendor-id="1027"/);
    expect(filter).toMatch(/product-id="24597"/);
  });
});
