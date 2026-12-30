import { describe, expect, it } from "vitest";
import { applyHomography } from "../src/lib/calibration";
import { clipLaserGcode, safeInset } from "../src/lib/clip";
import { rectangleBorder } from "../src/lib/designs";
import { polylinesToGcode } from "../src/lib/image-gcode";
import { fitDesignToShape } from "../src/lib/lineup";
import { detectMat, detectWorkpieceOnMat } from "../src/lib/mat";
import { defaultSampleMatPose, matMmToArm } from "../src/lib/mat-pose";
import { renderMat } from "../src/lib/mat-synth";
import { mapShape } from "../src/lib/shape";

describe("detected workpiece clipping", () => {
  it("keeps a fitted border inside the detected mock workpiece", () => {
    const image = renderMat({
      rotationDeg: 14,
      perspective: 0.4,
      workpiece: { xIn: 2.4, yIn: 1.7, wIn: 3, hIn: 3, angleDeg: 12, color: [92, 62, 40] },
    });
    const mat = detectMat(image)!;
    const piece = detectWorkpieceOnMat(image, mat)!;
    const pose = defaultSampleMatPose().pose;
    const outline = piece.outlineMatMm.map((point) => matMmToArm(pose, point));
    const mapped = mapShape(piece.shape, (point) => {
      const matPoint = applyHomography(mat.homography, point);
      return matPoint ? matMmToArm(pose, matPoint) : null;
    })!;
    const fitted = fitDesignToShape(mapped, 40, 28, 3, "centroid")!;
    const raw = polylinesToGcode(rectangleBorder(40, 28), fitted, {
      power: 0.7,
      scale: "s1000",
      feed: 1800,
      travelFeed: 3000,
      z: 3,
      designWidth: 40,
      designHeight: 28,
    });
    const clipped = clipLaserGcode(raw, outline, 3);
    expect(safeInset(outline, 3)).not.toBeNull();
    expect(clipped.split("\n").filter((line) => line.startsWith("G1")).length).toBeGreaterThanOrEqual(4);
    expect(clipped).not.toMatch(/no safe burn area/);
  });
});
