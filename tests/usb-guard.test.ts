import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { USB_ALLOW, USB_NONE, usbAccessMessage, usbFailureMessage } from "../src/lib/usb-guard";

const plugin = readFileSync(new URL("../android/app/src/main/java/bot/grok/robotdriver/RobotDriverLinkPlugin.java", import.meta.url), "utf8");

describe("USB access messages", () => {
  it("asks for a data cable when no device is listed", () => {
    expect(usbAccessMessage([], false)).toBe(USB_NONE);
    expect(USB_NONE).toMatch(/cable carries data/);
  });

  it("asks to allow USB when a device is present without permission", () => {
    expect(usbAccessMessage([{ permitted: false }], false)).toBe(USB_ALLOW);
  });

  it("asks to allow USB when permission is denied", () => {
    expect(usbAccessMessage([{ permitted: true, serialNumber: "HUECAM" }], true)).toBe(USB_ALLOW);
    expect(usbFailureMessage(new Error("USB permission was not granted."), true)).toBe(USB_ALLOW);
    expect(usbFailureMessage(new DOMException("No device selected", "NotFoundError"))).toBe(USB_NONE);
  });

  it("reads serial only after permission and keeps the USB permission intent explicit", () => {
    const row = plugin.slice(plugin.indexOf("private JSObject usbRow(UsbDevice device, boolean permitted)"), plugin.indexOf("private UsbEndpoint"));
    expect(row).toMatch(/if \(permitted\)/);
    expect(row.indexOf("if (permitted)")).toBeLessThan(row.indexOf("getSerialNumber"));
    expect(plugin).toMatch(/intent\.setPackage/);
    expect(plugin).toMatch(/FLAG_MUTABLE/);
    expect(plugin).toMatch(/RECEIVER_NOT_EXPORTED/);
    expect(plugin).toMatch(/public void usbListAll[\s\S]*catch \(Exception error\)/);
    expect(plugin).toMatch(/Allow USB access for RobotDriver/);
  });
});
