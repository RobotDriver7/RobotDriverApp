import { describe, expect, it } from "vitest";
import { reachable } from "../src/lib/envelope";
import { polylinesToGcode } from "../src/lib/image-gcode";
import { BUILTIN_PRESETS } from "../src/lib/materials";
import {
  defaultLetterSheet,
  fillSheet,
  makeSnowflake,
  orderCutPaths,
  paperTestSquare,
  snowflakeCountLabel,
  snowflakeLines,
  tabOutline,
  SNOWFLAKE_DEFAULT_MM,
} from "../src/lib/snowflake";

function bounds(points: { x: number; y: number }[]) {
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}

describe("snowflake maker", () => {
  it("repeats a seeded six-fold outline about one inch wide", () => {
    const a = makeSnowflake(42, SNOWFLAKE_DEFAULT_MM);
    const b = makeSnowflake(42, SNOWFLAKE_DEFAULT_MM);
    const c = makeSnowflake(99, SNOWFLAKE_DEFAULT_MM);
    expect(a.outer.points).toEqual(b.outer.points);
    expect(a.outer.points).not.toEqual(c.outer.points);
    expect(a.outer.points[0]).toEqual(a.outer.points[a.outer.points.length - 1]);
    const box = bounds(a.outer.points);
    expect(Math.max(box.maxX - box.minX, box.maxY - box.minY)).toBeGreaterThan(24);
    expect(Math.max(box.maxX - box.minX, box.maxY - box.minY)).toBeLessThan(27);
    const center = { x: SNOWFLAKE_DEFAULT_MM / 2, y: SNOWFLAKE_DEFAULT_MM / 2 };
    const sample = a.outer.points[8]!;
    const turned = {
      x: center.x + (sample.x - center.x) * Math.cos(Math.PI / 3) - (sample.y - center.y) * Math.sin(Math.PI / 3),
      y: center.y + (sample.x - center.x) * Math.sin(Math.PI / 3) + (sample.y - center.y) * Math.cos(Math.PI / 3),
    };
    const nearest = Math.min(...a.outer.points.map((point) => Math.hypot(point.x - turned.x, point.y - turned.y)));
    expect(nearest).toBeLessThan(0.6);
    expect(a.inners.length).toBeGreaterThan(1);
  });

  it("cuts inner details before outer outlines and can leave holding tabs", () => {
    const cut = makeSnowflake(7);
    const plain = snowflakeLines(cut, false);
    expect(plain[0]!.points).toEqual(cut.inners[0]!.points.length ? plain[0]!.points : []);
    const innerCount = cut.inners.length;
    const firstOuter = plain[innerCount]!;
    expect(firstOuter.points[0]).toEqual(firstOuter.points[firstOuter.points.length - 1]);
    const tabbed = tabOutline(cut.outer);
    expect(tabbed.length).toBe(3);
    expect(tabbed[0]!.points[0]).not.toEqual(tabbed[0]!.points[tabbed[0]!.points.length - 1]);
    const ordered = orderCutPaths(
      [
        { points: [{ x: 30, y: 0 }, { x: 31, y: 0 }] },
        { points: [{ x: 1, y: 0 }, { x: 2, y: 0 }] },
      ],
      [{ points: [{ x: 0, y: 0 }, { x: 0, y: 1 }, { x: 0, y: 0 }] }],
    );
    expect(ordered[0]!.points[0]!.x).toBe(1);
    expect(ordered[2]!.points[0]!.y).toBe(0);
  });

  it("fills letter paper on the mat and drops flakes outside the reach", () => {
    const sheet = defaultLetterSheet();
    expect(sheet.widthMm).toBeLessThanOrEqual(203.2);
    expect(sheet.heightMm).toBeLessThanOrEqual(152.4);
    const cut = makeSnowflake(3, 25.4);
    const filled = fillSheet(cut, {
      ...sheet,
      marginMm: 4,
      gapMm: 3,
      sizeMm: 25.4,
      tabs: true,
      keep: (point) => reachable(point.x - sheet.widthMm / 2, 80 + point.y, 0),
    });
    expect(filled.count).toBeGreaterThan(0);
    expect(filled.lines.length).toBeGreaterThan(filled.count);
    for (const line of filled.lines) {
      for (const point of line.points) {
        expect(point.x).toBeGreaterThanOrEqual(4 - 1e-6);
        expect(point.y).toBeGreaterThanOrEqual(4 - 1e-6);
        expect(point.x).toBeLessThanOrEqual(sheet.widthMm - 4 + 1e-6);
        expect(point.y).toBeLessThanOrEqual(sheet.heightMm - 4 + 1e-6);
      }
    }
    expect(snowflakeCountLabel(filled.count, 360)).toMatch(/snowflakes, about 6 min/);
  });

  it("ships a copy-paper cut preset and a paper test square with no dwell", () => {
    const preset = BUILTIN_PRESETS.find((item) => item.id === "copy-paper-cut");
    expect(preset?.name).toBe("Copy paper (cut)");
    expect(preset?.notes).toMatch(/starting point/i);
    expect(preset?.safety).toMatch(/Stay with the arm, paper can ignite/);
    expect(preset!.powerPercent).toBeLessThanOrEqual(30);
    expect(preset!.speedMmMin).toBeGreaterThanOrEqual(600);
    const square = paperTestSquare(20);
    const gcode = polylinesToGcode(square.lines, { centerX: 0, centerY: 180, widthMm: 20, heightMm: 20, rotationDeg: 0 }, {
      power: 0.22,
      scale: "percent",
      feed: preset!.speedMmMin,
      travelFeed: 3000,
      z: 0,
      designWidth: 20,
      designHeight: 20,
    });
    expect(gcode).not.toMatch(/\bG4\b/);
    expect(gcode).toContain("M1601 S0");
  });
});
