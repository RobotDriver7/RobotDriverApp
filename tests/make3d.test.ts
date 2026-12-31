import { describe, expect, it } from "vitest";
import { fillMask, maskFromLines, sampleMask } from "../src/lib/design-mask";
import {
  buildHeightField,
  fieldHeightRange,
  heightFieldTriangles,
  make3dStl,
  readBinaryStl,
  stlIsManifold,
  stlTriangleCount,
  type Make3dMode,
} from "../src/lib/make3d";

const options = { sizeMm: 60, baseMm: 2, reliefMm: 1.4, borderMm: 3 };

describe("make 3d", () => {
  it("writes a binary watertight manifold STL for every mode", () => {
    const mask = sampleMask(80, 64);
    const modes: Make3dMode[] = ["raised", "engraved", "lithophane", "cutter", "keychain"];
    for (const mode of modes) {
      const stamp = mode === "cutter";
      const field = buildHeightField(mask, { ...options, mode, stamp });
      const tris = heightFieldTriangles(field);
      expect(tris.length, mode).toBeGreaterThan(20);
      expect(stlIsManifold(tris), mode).toBe(true);
      const buffer = make3dStl(mask, { ...options, mode, stamp });
      expect(buffer.byteLength).toBe(84 + tris.length * 50);
      expect(stlTriangleCount(buffer)).toBe(tris.length);
      expect(readBinaryStl(buffer)).toHaveLength(tris.length);
      const upward = tris.filter((tri) => tri.normal[2] > 0.6).length;
      const downward = tris.filter((tri) => tri.normal[2] < -0.6).length;
      expect(upward, mode).toBeGreaterThan(10);
      expect(downward, mode).toBeGreaterThan(10);
      const header = new TextDecoder().decode(new Uint8Array(buffer, 0, 19));
      expect(header).toBe("RobotDriver Make 3D");
    }
  });

  it("makes a cookie-cutter outline and a lithophane with changing thickness", () => {
    const mask = sampleMask(80, 64);
    const cutter = buildHeightField(mask, { ...options, mode: "cutter" });
    const filled = cutter.solid.reduce((sum, value) => sum + value, 0);
    expect(filled).toBeGreaterThan(20);
    expect(filled).toBeLessThan(cutter.solid.length * 0.7);
    expect(stlIsManifold(heightFieldTriangles(cutter))).toBe(true);

    const litho = buildHeightField(mask, { ...options, mode: "lithophane" });
    const range = fieldHeightRange(litho);
    expect(range.max - range.min).toBeGreaterThan(0.8);
  });

  it("raises dark marks and cuts a keychain hole", () => {
    const mask = sampleMask(80, 64);
    const raised = buildHeightField(mask, { ...options, mode: "raised" });
    const mid = raised.top[Math.floor(raised.rows / 2) * raised.cols + Math.floor(raised.cols / 2)]!;
    const corner = raised.top[0]!;
    expect(mid).toBeGreaterThan(corner);

    const key = buildHeightField(mask, { ...options, mode: "keychain" });
    expect(key.solid.some((value) => value === 0)).toBe(true);
    expect(key.solid[0]).toBe(1);
    expect(stlIsManifold(heightFieldTriangles(key))).toBe(true);
  });

  it("mirrors a stamp so the pressed mark reads the right way", () => {
    const mask = { width: 80, height: 64, values: new Float32Array(80 * 64) };
    for (let y = 24; y < 40; y++) {
      for (let x = 8; x < 22; x++) mask.values[y * mask.width + x] = 1;
    }
    const stamp = buildHeightField(mask, { ...options, mode: "cutter", stamp: true, borderMm: 0 });
    const raised = buildHeightField(mask, { ...options, mode: "raised", borderMm: 0 });
    const row = Math.floor(stamp.rows * 0.5);
    const peak = (field: typeof stamp) => {
      let best = 0;
      let at = 0;
      for (let x = 0; x < field.cols; x++) {
        const h = field.top[row * field.cols + x]!;
        if (h > best) { best = h; at = x; }
      }
      return at;
    };
    expect(peak(raised)).toBeLessThan(raised.cols / 2);
    expect(peak(stamp)).toBeGreaterThan(stamp.cols / 2);
  });

  it("fills a thin outline so a raised plate has a solid body", () => {
    const outline = maskFromLines([{ points: [
      { x: 8, y: 8 }, { x: 40, y: 8 }, { x: 40, y: 32 }, { x: 8, y: 32 }, { x: 8, y: 8 },
    ] }], 48, 40, 48, 40);
    const filled = fillMask(outline);
    const center = filled.values[20 * filled.width + 24]!;
    expect(center).toBeGreaterThan(0.5);
  });
});
