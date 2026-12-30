import { describe, expect, it } from "vitest";
import {
  applyLaserCommand,
  emptyLaser,
  huenitPowerS,
  laserOffCommands,
  laserOnCommand,
  rewriteLaserGcode,
  setLaserDialect,
} from "../src/lib/laser";
import { rasterToGcode } from "../src/lib/image-gcode";

describe("HUENIT laser commands", () => {
  it("defaults to official M1601 power commands", () => {
    setLaserDialect("huenit");
    expect(huenitPowerS(0.2)).toBe(200);
    expect(laserOnCommand(0.7)).toBe("M1601 S700");
    expect(laserOffCommands()).toEqual(["M1601 S0", "M1601 S-2"]);
    const on = applyLaserCommand(emptyLaser(), "M1601 S500");
    expect(on.on).toBe(true);
    expect(on.power).toBeCloseTo(0.5, 5);
    const armed = applyLaserCommand(emptyLaser(), "M1601 S-1");
    expect(armed.on).toBe(false);
    const off = applyLaserCommand(on, "M1601 S0");
    expect(off.on).toBe(false);
  });

  it("rewrites Marlin M3/M5 the way official LAB does", () => {
    setLaserDialect("huenit");
    const rewritten = rewriteLaserGcode("M3\nG1 X1\nM5\n", 40);
    expect(rewritten).toContain("M1601 S400");
    expect(rewritten).toContain("M1601 S0");
    expect(rewritten).not.toMatch(/^M3$/m);
  });

  it("keeps M3/M5 only when the advanced Marlin dialect is selected", () => {
    setLaserDialect("marlin", "percent");
    expect(laserOnCommand(0.2, "percent")).toBe("M3 S20");
    setLaserDialect("huenit");
  });

  it("emits M1601 in generated raster jobs", () => {
    setLaserDialect("huenit");
    const pixels = new Uint8ClampedArray(4 * 4 * 4);
    for (let i = 0; i < pixels.length; i += 4) {
      pixels[i] = 0;
      pixels[i + 1] = 0;
      pixels[i + 2] = 0;
      pixels[i + 3] = 255;
    }
    const gcode = rasterToGcode(pixels, 4, 4, {
      placement: { centerX: 0, centerY: 200, widthMm: 10, heightMm: 2, rotationDeg: 0 },
      power: 0.4,
      scale: "s1000",
      feed: 1200,
      travelFeed: 3000,
      z: 0,
      threshold: 140,
      mode: "threshold",
      lineIntervalMm: 1,
      passes: 1,
    });
    expect(gcode).toContain("M1601 S-1");
    expect(gcode).toContain("M1601 S400");
    expect(gcode).toContain("M1601 S0");
    expect(gcode).toContain("M1601 S-2");
    expect(gcode).not.toContain("M3 ");
  });
});
