import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { gcodeBurnPaths } from "../src/lib/design-preview";
import { setLaserDialect } from "../src/lib/laser";
import { LASER_PROJECTS } from "../src/lib/learn-projects";
import {
  POWER_LADDER_GAP_MM,
  POWER_LADDER_LINE_MM,
  POWER_LADDER_LINES,
  POWER_LADDER_SPEED_MM_MIN,
  powerLadderGcode,
  powerLadderLines,
  powerLadderPowers,
  powerLadderSize,
} from "../src/lib/power-ladder";
import { findPreset } from "../src/lib/materials";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");

describe("power test ladder and laser readout", () => {
  it("shows a live percent on the Jog laser power bar", () => {
    expect(html).toMatch(/id="laser-power-out"/);
    expect(html).toMatch(/id="laser-power"/);
    expect(main).toMatch(/laser-power-out/);
    expect(main).toMatch(/"laser-power"/);
  });

  it("builds 20 one-inch lines from 5% to 100% with laser off during travel", () => {
    setLaserDialect("huenit", "s1000");
    expect(POWER_LADDER_LINES).toBe(20);
    expect(POWER_LADDER_LINE_MM).toBe(25.4);
    expect(POWER_LADDER_GAP_MM).toBe(2.54);
    expect(POWER_LADDER_SPEED_MM_MIN).toBeGreaterThanOrEqual(1000);
    expect(POWER_LADDER_SPEED_MM_MIN).toBeLessThanOrEqual(1500);
    expect(powerLadderPowers()).toEqual([5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100]);
    const lines = powerLadderLines();
    expect(lines).toHaveLength(20);
    expect(lines[1]!.x - lines[0]!.x).toBeCloseTo(2.54, 5);
    expect(lines[0]!.y1 - lines[0]!.y0).toBeCloseTo(25.4, 5);
    const size = powerLadderSize();
    const gcode = powerLadderGcode(
      { centerX: 0, centerY: 180, widthMm: size.widthMm, heightMm: size.heightMm, rotationDeg: 0 },
      { scale: "s1000", travelFeed: 3000, z: 0 },
    );
    expect(gcode).toMatch(/M1601 S50/);
    expect(gcode).toMatch(/M1601 S1000/);
    expect(gcode).toMatch(/F1200/);
    expect(gcode).toMatch(/M1601 S0/);
    expect(gcode).not.toMatch(/\bG28\b/);
    expect(gcode).toMatch(/; LABEL 5/);
    expect(gcode).toMatch(/; LABEL 100/);
    const preview = gcodeBurnPaths(gcode);
    expect(preview.lines.filter((line) => (line.power ?? 0) >= 5).length).toBeGreaterThanOrEqual(20);
    expect(new Set(preview.lines.map((line) => line.power).filter((power) => power && power % 5 === 0 && power >= 5 && power <= 100)).size).toBe(20);
  });

  it("lists the ladder in Laser samples and Learn, with wood defaults and Sim Burn", () => {
    expect(html).toMatch(/data-sample="ladder"/);
    expect(html).toMatch(/Power test ladder/);
    expect(LASER_PROJECTS.some((project) => project.id === "laser-power-ladder" && project.design.kind === "ladder")).toBe(true);
    expect(findPreset("softwood", [])?.focusZ ?? 0).toBe(0);
    expect(main).toMatch(/function openPowerLadder/);
    expect(main).toMatch(/prefillSimBurn\("wood", 100, POWER_LADDER_SPEED_MM_MIN, true\)/);
    expect(main).toMatch(/powerLadderJob/);
    const shapePlace = main.slice(main.indexOf("async function applyCamShape"), main.indexOf("async function autoPositionShape"));
    expect(shapePlace).toMatch(/powerLadderJob/);
    expect(shapePlace).toMatch(/widthMm: size\.width, heightMm: size\.height/);
    expect(shapePlace).toMatch(/kept at 1 inch lines/);
    expect(css).toMatch(/#laser-power/);
  });
});
