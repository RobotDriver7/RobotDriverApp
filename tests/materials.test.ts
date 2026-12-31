import { describe, expect, it } from "vitest";
import { rasterToGcode } from "../src/lib/image-gcode";
import { BUILTIN_PRESETS, CLEAR_ACRYLIC_NOTE, LASER_MODULE } from "../src/lib/materials";
import { testGridCells, testGridGcode } from "../src/lib/test-grid";

describe("2.5 W material presets", () => {
  it("covers the requested light-engraving materials", () => {
    expect(LASER_MODULE.opticalPowerMw).toBe(2500);
    const names = BUILTIN_PRESETS.map((item) => item.name);
    for (const name of [
      "Softwood",
      "Hardwood",
      "Plywood",
      "MDF",
      "Leather",
      "Copy paper (cut)",
      "Cardboard / paper",
      "Cork",
      "Anodized aluminum",
      "Coated / painted",
      "Dark / opaque acrylic",
    ]) {
      expect(names).toContain(name);
    }
    expect(CLEAR_ACRYLIC_NOTE).toMatch(/Clear acrylic/);
    for (const preset of BUILTIN_PRESETS) {
      expect(preset.powerPercent).toBeGreaterThan(0);
      expect(preset.powerPercent).toBeLessThanOrEqual(100);
      expect(preset.passes).toBeGreaterThanOrEqual(1);
      expect(preset.lineIntervalMm).toBeGreaterThan(0);
      expect((preset.goodFor || "").length).toBeGreaterThan(4);
      expect(preset.safety || "").toMatch(/Ventilat|goggles|ignite|PVC|vinyl|smoke|fumes/i);
    }
  });

  it("builds a power versus speed matrix", () => {
    const options = {
      placement: { centerX: 0, centerY: 200, widthMm: 40, heightMm: 40, rotationDeg: 0 },
      powerMin: 20,
      powerMax: 80,
      powerSteps: 3,
      speedMin: 600,
      speedMax: 1800,
      speedSteps: 3,
      cellMm: 6,
      gapMm: 3,
      passes: 1,
      lineIntervalMm: 0.5,
      z: 0,
      travelFeed: 3000,
      scale: "percent" as const,
    };
    const cells = testGridCells(options);
    expect(cells).toHaveLength(9);
    expect(cells[0]).toMatchObject({ powerPercent: 20, speedMmMin: 600 });
    expect(cells[8]).toMatchObject({ powerPercent: 80, speedMmMin: 1800 });
    const gcode = testGridGcode(options);
    expect(gcode).toContain("M1601 S200");
    expect(gcode).toContain("M1601 S800");
    expect(gcode).toContain("F600");
    expect(gcode).toContain("F1800");
    expect(gcode).toContain("M1601 S0");
  });

  it("repeats raster passes and respects line interval", () => {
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
      scale: "percent",
      feed: 1200,
      travelFeed: 3000,
      z: 0,
      threshold: 140,
      mode: "threshold",
      lineIntervalMm: 1,
      passes: 2,
    });
    const burns = gcode.split("\n").filter((line) => line.startsWith("G1 "));
    expect(burns.length).toBe(4);
  });
});
