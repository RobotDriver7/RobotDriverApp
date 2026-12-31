import { describe, expect, it } from "vitest";
import {
  DEFAULT_PLACEMENT,
  anchorCoords,
  placeFromAnchor,
  resetPlacement,
  snapCenter,
  type JobPlacement,
} from "../src/lib/placement";

const moved: JobPlacement = {
  centerX: 18.4,
  centerY: 241.2,
  widthMm: 62,
  heightMm: 28,
  rotationDeg: 35,
};

describe("placement reset and anchors", () => {
  it("restores the saved default position, rotation, and size", () => {
    const baseline: JobPlacement = { centerX: 4, centerY: 190, widthMm: 40, heightMm: 22, rotationDeg: 0 };
    expect(resetPlacement(baseline)).toEqual(baseline);
    expect(resetPlacement(baseline)).not.toBe(baseline);
    expect(resetPlacement(DEFAULT_PLACEMENT)).toEqual({
      centerX: 0,
      centerY: 200,
      widthMm: 40,
      heightMm: 40,
      rotationDeg: 0,
    });
    const restored = resetPlacement(baseline);
    expect(restored.centerX).not.toBe(moved.centerX);
    expect(restored.rotationDeg).toBe(0);
    expect(restored.widthMm).toBe(40);
    expect(restored.heightMm).toBe(22);
  });

  it("round-trips the corner anchor through the center", () => {
    const corner = anchorCoords(moved, "corner");
    const back = placeFromAnchor(moved, "corner", corner.x, corner.y);
    expect(back.centerX).toBeCloseTo(moved.centerX, 6);
    expect(back.centerY).toBeCloseTo(moved.centerY, 6);
    expect(anchorCoords(moved, "center")).toEqual({ x: moved.centerX, y: moved.centerY });
  });

  it("snaps to the mat center before the grid", () => {
    const nearCenter = snapCenter({ ...moved, centerX: 1.2, centerY: 199.1 }, [{ x: 0, y: 200 }], 25.4, 3);
    expect(nearCenter.centerX).toBe(0);
    expect(nearCenter.centerY).toBe(200);
    const nearGrid = snapCenter({ ...moved, centerX: 25.8, centerY: 50.2 }, [], 25.4, 1);
    expect(nearGrid.centerX).toBeCloseTo(25.4, 6);
    expect(nearGrid.centerY).toBeCloseTo(50.8, 6);
    const far = snapCenter(moved, [{ x: 0, y: 200 }], 25.4, 1);
    expect(far.centerX).toBe(moved.centerX);
  });
});
