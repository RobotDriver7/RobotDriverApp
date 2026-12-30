import { describe, expect, it } from "vitest";
import { applyHomography } from "../src/lib/calibration";
import { clipLaserGcode, insetConvex } from "../src/lib/clip";
import { detectMat, detectWorkpieceOnMat } from "../src/lib/mat";
import { MAT_INCH_MM, renderMat } from "../src/lib/mat-synth";
import { fitMatPose, matMmToArm, matReachWarning, RULER_CORNERS, type MatTeachPoint } from "../src/lib/mat-pose";

const SQUARE = { xIn: 2.5, yIn: 2, wIn: 3, hIn: 3, angleDeg: 12, color: [90, 58, 38] as [number, number, number] };

describe("cutting mat detection", () => {
  it("recovers millimetres from a rotated, perspective view", () => {
    const image = renderMat({ rotationDeg: 28, perspective: 0.7, workpiece: SQUARE });
    const mat = detectMat(image);
    expect(mat).not.toBeNull();
    expect(mat!.orientationCertain).toBe(true);
    expect(mat!.confidence).toBeGreaterThan(0.55);
    expect(mat!.houghFamilies).toBe(2);
    const probe = applyHomography(image.matToPixel, { x: 4 * MAT_INCH_MM, y: 3 * MAT_INCH_MM });
    expect(probe).not.toBeNull();
    const back = applyHomography(mat!.homography, probe!);
    expect(back).not.toBeNull();
    expect(Math.abs(back!.x - 4 * MAT_INCH_MM)).toBeLessThan(4);
    expect(Math.abs(back!.y - 3 * MAT_INCH_MM)).toBeLessThan(4);
    expect(mat!.gridLinesPx.length).toBeGreaterThan(10);
  });

  it("keeps the origin when the mat is turned 180 degrees", () => {
    const image = renderMat({ rotationDeg: 180, perspective: 0.35 });
    const mat = detectMat(image);
    expect(mat?.orientationCertain).toBe(true);
    const origin = applyHomography(image.matToPixel, { x: 0, y: 0 })!;
    const nearest = mat!.cornersPx.reduce(
      (best, corner) => (Math.hypot(corner.x - origin.x, corner.y - origin.y) < Math.hypot(best.x - origin.x, best.y - origin.y) ? corner : best),
      mat!.cornersPx[0]!,
    );
    expect(Math.hypot(nearest.x - mat!.cornersPx[0]!.x, nearest.y - mat!.cornersPx[0]!.y)).toBeLessThan(8);
  });

  it("measures a rotated square on the mat", () => {
    const image = renderMat({ rotationDeg: 18, perspective: 0.45, workpiece: SQUARE });
    const mat = detectMat(image)!;
    const piece = detectWorkpieceOnMat(image, mat);
    expect(piece).not.toBeNull();
    expect(piece!.shape.kind).toBe("square");
    expect(Math.abs(piece!.widthMm / MAT_INCH_MM - 3)).toBeLessThan(0.25);
    expect(Math.abs(piece!.heightMm / MAT_INCH_MM - 3)).toBeLessThan(0.25);
    expect(piece!.label).toMatch(/3\.0 x 3\.0 in square/);
    expect(Math.abs(piece!.centerMatMm.x / MAT_INCH_MM - 4)).toBeLessThan(0.3);
    expect(Math.abs(piece!.centerMatMm.y / MAT_INCH_MM - 3.5)).toBeLessThan(0.3);
  });
});

describe("four-corner mat registration", () => {
  function posePoints(origin: { x: number; y: number }, angleDeg: number, scale: number, noise = 0): MatTeachPoint[] {
    const rad = (angleDeg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    return RULER_CORNERS.map((corner, index) => {
      const x = corner.inchX * MAT_INCH_MM;
      const y = corner.inchY * MAT_INCH_MM;
      const bump = noise ? (index % 2 === 0 ? noise : -noise) : 0;
      return {
        inchX: corner.inchX,
        inchY: corner.inchY,
        arm: {
          x: origin.x + scale * (cos * x - sin * y) + bump,
          y: origin.y + scale * (sin * x + cos * y),
        },
      };
    });
  }

  it("fits position, rotation, and scale from the four ruler corners", () => {
    const fit = fitMatPose(posePoints({ x: -40, y: 170 }, 12, 1));
    expect(fit).not.toBeNull();
    expect(fit!.ok).toBe(true);
    expect(Math.abs(fit!.pose.angleDeg - 12)).toBeLessThan(0.2);
    expect(Math.abs(fit!.scale - 1)).toBeLessThan(0.01);
    expect(fit!.rmsMm).toBeLessThan(0.2);
    const mapped = matMmToArm(fit!.pose, { x: 8 * MAT_INCH_MM, y: 6 * MAT_INCH_MM });
    const taught = posePoints({ x: -40, y: 170 }, 12, 1)[2]!;
    expect(Math.hypot(mapped.x - taught.arm.x, mapped.y - taught.arm.y)).toBeLessThan(0.2);
  });

  it("flags a bad touch and still fits the three good corners", () => {
    const points = posePoints({ x: -40, y: 170 }, 8, 1);
    points[2] = { ...points[2]!, arm: { x: points[2]!.arm.x + 18, y: points[2]!.arm.y - 9 } };
    const bad = fitMatPose(points);
    expect(bad!.ok).toBe(false);
    expect(bad!.residuals[2]!.flagged).toBe(true);
    const skipped = points.map((point, index) => (index === 2 ? { ...point, skipped: true } : point));
    const fit = fitMatPose(skipped);
    expect(fit!.ok).toBe(true);
    expect(fit!.residuals[2]!.skipped).toBe(true);
    expect(fit!.message).toMatch(/three reachable/);
  });

  it("warns when a ruler corner is outside the reachable sector", () => {
    const far = fitMatPose(posePoints({ x: 0, y: 40 }, 0, 1));
    expect(matReachWarning(far!.pose, 0)).toMatch(/outside the reachable sector/);
  });
});

describe("workpiece clipping", () => {
  it("keeps laser-on moves inside the outline minus margin", () => {
    const outline = [
      { x: 0, y: 0 },
      { x: 40, y: 0 },
      { x: 40, y: 40 },
      { x: 0, y: 40 },
    ];
    const inset = insetConvex(outline, 3);
    expect(inset).not.toBeNull();
    expect(inset![0]!.x).toBeCloseTo(3, 1);
    const gcode = ["G21", "G90", "M1601 S-1", "G0 X-10 Y20", "M1601 S700", "G1 X50 Y20 F800", "M1601 S0", "M1601 S-2"].join("\n");
    const clipped = clipLaserGcode(gcode, outline, 3);
    expect(clipped).toMatch(/G1 X37\.00 Y20\.00/);
    expect(clipped).not.toMatch(/G1 X50/);
    expect(clipped).toMatch(/M1601 S0/);
  });

  it("still clips when the detected outline is a dense non-convex ring", () => {
    const outline = [];
    for (let i = 0; i < 24; i++) {
      const rad = (i / 24) * Math.PI * 2;
      const wobble = i % 2 === 0 ? 20 : 18.5;
      outline.push({ x: 20 + Math.cos(rad) * wobble, y: 20 + Math.sin(rad) * wobble });
    }
    const gcode = ["G21", "G90", "M1601 S-1", "G0 X20 Y20", "M1601 S700", "G1 X20 Y36 F800", "M1601 S0"].join("\n");
    const clipped = clipLaserGcode(gcode, outline, 3);
    expect(clipped).toMatch(/G1 /);
    expect(clipped).not.toMatch(/no safe burn area/);
  });
});
