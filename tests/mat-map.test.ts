import { describe, expect, it } from "vitest";
import { applyHomography } from "../src/lib/calibration";
import { downscaleImage, manualOutline, mapToMatMm, matMmToMap, outlineReadout, rectifyMat, scaleHomographyToFull } from "../src/lib/mat-map";
import { MAT_INCH_MM, renderMat } from "../src/lib/mat-synth";
import { detectMat } from "../src/lib/mat";

describe("rectified mat map", () => {
  it("puts a known mat point back on the rectified grid", () => {
    const photo = renderMat({ rotationDeg: 22, perspective: 0.5 });
    const mat = detectMat(photo);
    expect(mat).not.toBeNull();
    const map = rectifyMat(photo, mat!.homography);
    const target = matMmToMap({ x: 4 * MAT_INCH_MM, y: 3 * MAT_INCH_MM }, map.width, map.height);
    const back = mapToMatMm(target, map.width, map.height);
    expect(back.x).toBeCloseTo(4 * MAT_INCH_MM, 4);
    expect(back.y).toBeCloseTo(3 * MAT_INCH_MM, 4);
    const src = applyHomography(photo.matToPixel, { x: 4 * MAT_INCH_MM, y: 3 * MAT_INCH_MM })!;
    const i = (Math.round(target.y) * map.width + Math.round(target.x)) * 4;
    const j = (Math.round(src.y) * photo.width + Math.round(src.x)) * 4;
    expect(Math.abs(map.data[i]! - photo.data[j]!)).toBeLessThan(40);
    expect(map.width).toBe(8 * 72);
    expect(map.height).toBe(6 * 72);
  });

  it("places a manual piece against the default 1,1 stop", () => {
    const outline = manualOutline({
      kind: "square",
      unit: "in",
      widthMm: 3 * MAT_INCH_MM,
      heightMm: 3 * MAT_INCH_MM,
      widthIn: 3,
      heightIn: 3,
      stopX: 1,
      stopY: 1,
    });
    const text = outlineReadout(outline, 0);
    expect(text).toMatch(/Center 2\.50, 2\.50 in/);
    expect(text).toMatch(/3\.00 × 3\.00 in/);
    expect(outline[0]).toEqual({ x: MAT_INCH_MM, y: MAT_INCH_MM });
  });

  it("keeps a downscaled homography aligned with the full photo", () => {
    const photo = renderMat({ width: 1280, height: 960, rotationDeg: 16, perspective: 0.4 });
    const small = downscaleImage(photo, 720);
    expect(small.scale).toBeLessThan(1);
    const mat = detectMat(small.image);
    expect(mat).not.toBeNull();
    const full = scaleHomographyToFull(mat!.homography, small.scale);
    const probe = applyHomography(photo.matToPixel, { x: 4 * MAT_INCH_MM, y: 3 * MAT_INCH_MM })!;
    const back = applyHomography(full, probe)!;
    expect(Math.abs(back.x - 4 * MAT_INCH_MM)).toBeLessThan(6);
    expect(Math.abs(back.y - 3 * MAT_INCH_MM)).toBeLessThan(6);
  });
});
