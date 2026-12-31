import { describe, expect, it } from "vitest";
import { ch341BaudRegisters } from "../src/lib/camera-usb";
import { readFileSync } from "node:fs";
import { FTDI_LATENCY_MS, ftdiBaudDivisor, isArmUsbSerial, isCameraUsbSerial, stripFtdiStatus } from "../src/lib/ftdi";
import { taughtBandAt, upsertTaughtBand } from "../src/lib/teach-limits";
import { officialReachable, reachable, radiusBandAt, setTaughtBands } from "../src/lib/envelope";

describe("FTDI phone USB", () => {
  it("encodes 115200 baud the way the FT-X driver does", () => {
    expect(ftdiBaudDivisor(115200)).toBe(0x001a);
  });

  it("tells the arm and the camera apart by USB serial", () => {
    expect(isArmUsbSerial({ serialNumber: "HUEARM123" })).toBe(true);
    expect(isCameraUsbSerial({ serialNumber: "huecam9" })).toBe(true);
    expect(isCameraUsbSerial({ serialNumber: "HUEARM123" })).toBe(false);
  });

  it("drops the two FTDI status bytes from each packet", () => {
    expect(Array.from(stripFtdiStatus(Uint8Array.of(1, 2, 79, 75)))).toEqual([79, 75]);
    expect(stripFtdiStatus(Uint8Array.of(1, 2)).byteLength).toBe(0);
  });

  it("exposes modem-line control for the camera reset pulse", () => {
    const ftdi = readFileSync(new URL("../src/lib/ftdi.ts", import.meta.url), "utf8");
    const camera = readFileSync(new URL("../src/lib/camera-usb.ts", import.meta.url), "utf8");
    expect(FTDI_LATENCY_MS).toBe(1);
    expect(ftdi).toMatch(/SIO_SET_LATENCY_TIMER/);
    expect(ftdi).toMatch(/SIO_SET_DATA/);
    expect(ftdi).toMatch(/async setBaud/);
    expect(ftdi).toMatch(/async setSignals/);
    expect(camera).toMatch(/async setSignals/);
    expect(camera).toMatch(/0x10c4/);
  });

  it("encodes the camera stream baud for a CH340-style bridge", () => {
    const regs = ch341BaudRegisters(1_500_000);
    expect(regs.value & 0x80).toBe(0x80);
    expect(regs.value & 0x03).toBe(3);
  });
});

describe("taught reach limits", () => {
  it("keeps a safety margin inside the official band and accepts a taught override", () => {
    setTaughtBands([]);
    const band = radiusBandAt(0);
    expect(band).not.toBeNull();
    expect(officialReachable(0, 124, 0)).toBe(true);
    expect(reachable(0, 124, 0)).toBe(false);
    expect(reachable(0, 180, 0)).toBe(true);
    const taught = upsertTaughtBand([], { z: 0, inner: 100, outer: 300 });
    expect(taughtBandAt(taught, 0)?.inner).toBe(100);
    expect(taughtBandAt(taught, 30)).toBeNull();
    setTaughtBands(taught);
    expect(reachable(0, 110, 0)).toBe(true);
    setTaughtBands([]);
  });
});
