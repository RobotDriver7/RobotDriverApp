import { describe, expect, it } from "vitest";
import { maskFromLines, sampleMask } from "../src/lib/design-mask";
import { make3dStl, readBinaryStl, stlIsManifold } from "../src/lib/make3d";
import { makeSnowflake, snowflakeLines } from "../src/lib/snowflake";

describe("stress output", () => {
  it("keeps a large complex Make 3D mesh manifold", () => {
    const mask = sampleMask(240, 180);
    const started = Date.now();
    const buffer = make3dStl(mask, { mode: "raised", sizeMm: 140, baseMm: 2, reliefMm: 1.4, borderMm: 3 });
    const tris = readBinaryStl(buffer);
    expect(Date.now() - started).toBeLessThan(4000);
    expect(tris.length).toBeGreaterThan(1000);
    expect(stlIsManifold(tris)).toBe(true);
  });

  it("builds snowflake lines without empty geometry", () => {
    const lines = snowflakeLines(makeSnowflake(7, 40), true);
    expect(lines.length).toBeGreaterThan(4);
    expect(lines.every((line) => line.points.length >= 2)).toBe(true);
    const mask = maskFromLines(lines, 40, 40, 120, 120);
    const buffer = make3dStl(mask, { mode: "cutter", sizeMm: 60, baseMm: 2, reliefMm: 1.2, borderMm: 3, stamp: true });
    expect(stlIsManifold(readBinaryStl(buffer))).toBe(true);
  });
});
