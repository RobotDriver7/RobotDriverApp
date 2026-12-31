import { describe, expect, it } from "vitest";
import { focusOffsets, focusStripGcode, planFocusStrip, FOCUS_SQUARE_MM } from "../src/lib/focus-strip";
import { setLaserDialect } from "../src/lib/laser";

describe("focus test strip", () => {
  it("lays about six one-inch squares on the letter short side and varies only Z", () => {
    setLaserDialect("huenit", "s1000");
    expect(focusOffsets(6, 1, -2)).toEqual([-2, -1, 0, 1, 2, 3]);
    const plan = planFocusStrip({
      variable: "z",
      count: 6,
      step: 1,
      startOffset: -2,
      focusZ: 0,
      powerPercent: 22,
      speedMmMin: 780,
    });
    expect(plan.squares.length).toBeGreaterThanOrEqual(4);
    expect(plan.squares.length).toBeLessThanOrEqual(6);
    expect(plan.squares.some((square) => square.z === -2)).toBe(true);
    expect(plan.squares[0]!.sizeMm).toBe(FOCUS_SQUARE_MM);
    expect(new Set(plan.squares.map((square) => square.powerPercent))).toEqual(new Set([22]));
    expect(new Set(plan.squares.map((square) => square.speedMmMin))).toEqual(new Set([780]));
    const gcode = focusStripGcode(plan, { centerX: 0, centerY: 180, widthMm: plan.widthMm, heightMm: plan.heightMm, rotationDeg: 0 }, {
      scale: "s1000",
      travelFeed: 3000,
      burnLabels: false,
    });
    expect(gcode).toContain("M1601 S0");
    expect(gcode).not.toMatch(/\bG4\b/);
    expect(gcode).toMatch(/Z-2\.00/);
    expect(gcode).toMatch(/Z3\.00/);
    const labeled = focusStripGcode(plan, { centerX: 0, centerY: 180, widthMm: plan.widthMm, heightMm: plan.heightMm, rotationDeg: 0 }, {
      scale: "s1000",
      travelFeed: 3000,
      burnLabels: true,
    });
    expect(labeled).not.toMatch(/\bG4\b/);
    expect(labeled.split("\n").length).toBeGreaterThan(gcode.split("\n").length);
  });

  it("varies power only when that mode is chosen, and drops squares past the reach", () => {
    const plan = planFocusStrip({
      variable: "power",
      count: 6,
      step: 4,
      startOffset: -8,
      focusZ: 0,
      powerPercent: 22,
      speedMmMin: 780,
      toArm: (point) => ({ x: point.x, y: point.y }),
    });
    expect(plan.squares.every((square) => square.z === 0)).toBe(true);
    expect(plan.skipped).toBeGreaterThan(0);
    const kept = planFocusStrip({
      variable: "speed",
      count: 4,
      step: 80,
      startOffset: 700,
      focusZ: 1,
      powerPercent: 22,
      speedMmMin: 780,
    });
    expect(kept.squares.every((square) => square.powerPercent === 22 && square.z === 1)).toBe(true);
  });
});
