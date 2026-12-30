import { describe, expect, it } from "vitest";
import { clipLaserGcode } from "../src/lib/clip";
import { rectangleBorder } from "../src/lib/designs";
import { polylinesToGcode } from "../src/lib/image-gcode";
import { fitDesignToShape } from "../src/lib/lineup";
import {
  clampStop,
  convertDisplayedSize,
  loadManualPiece,
  manualOutline,
  orientManualShape,
  parseManualDraft,
  saveManualPiece,
  shapeFromManual,
} from "../src/lib/manual-place";
import { defaultSampleMatPose, matMmToArm } from "../src/lib/mat-pose";
import { MAT_INCH_MM } from "../src/lib/mat-synth";
import { mapShape } from "../src/lib/shape";

const base = {
  kind: "square",
  unit: "in",
  width: "3",
  height: "3",
  stopX: "1",
  stopY: "1",
};

describe("manual mat placement", () => {
  it("rejects empty, zero, and out-of-range caliper entries without substituting a size", () => {
    expect(parseManualDraft({ ...base, width: "" }).error).toMatch(/width/i);
    expect(parseManualDraft({ ...base, width: "0" }).ok).toBe(false);
    expect(parseManualDraft({ ...base, width: "-1" }).ok).toBe(false);
    expect(parseManualDraft({ ...base, stopX: "" }).error).toMatch(/stop/i);
    expect(parseManualDraft({ ...base, width: "9" }).error).toMatch(/does not fit/i);
    expect(parseManualDraft({ ...base, kind: "rectangle", height: "" }).ok).toBe(false);
    const ok = parseManualDraft(base);
    expect(ok.ok).toBe(true);
    expect(ok.piece?.widthIn).toBeCloseTo(3, 5);
  });

  it("keeps the physical size when the caliper unit changes", () => {
    const mm = convertDisplayedSize("1", "in", "mm");
    expect(mm).toBe("25.4");
    expect(convertDisplayedSize(mm, "mm", "in")).toBe("1.00");
    const inches = parseManualDraft(base).piece!;
    const metric = parseManualDraft({ ...base, unit: "mm", width: "76.2", height: "76.2" }).piece!;
    expect(metric.widthMm).toBeCloseTo(inches.widthMm, 5);
    expect(convertDisplayedSize("", "in", "mm")).toBe("");
  });

  it("draws triangle and oval outlines against the stop", () => {
    const triangle = parseManualDraft({ ...base, kind: "triangle", width: "2", height: "1.5" }).piece!;
    const outline = manualOutline(triangle);
    expect(outline).toHaveLength(3);
    expect(outline[0]).toEqual({ x: MAT_INCH_MM, y: MAT_INCH_MM });
    expect(outline[1]!.x).toBeCloseTo(3 * MAT_INCH_MM, 5);
    expect(outline[2]!.y).toBeCloseTo(MAT_INCH_MM + 1.5 * MAT_INCH_MM, 5);
    expect(outline[2]!.x).toBeCloseTo(2 * MAT_INCH_MM, 5);

    const oval = parseManualDraft({ ...base, kind: "oval", width: "2", height: "1" }).piece!;
    const ovalOutline = manualOutline(oval);
    const xs = ovalOutline.map((point) => point.x);
    const ys = ovalOutline.map((point) => point.y);
    expect(Math.min(...xs)).toBeCloseTo(MAT_INCH_MM, 4);
    expect(Math.max(...xs)).toBeCloseTo(3 * MAT_INCH_MM, 4);
    expect(Math.min(...ys)).toBeCloseTo(MAT_INCH_MM, 4);
    expect(Math.max(...ys)).toBeCloseTo(2 * MAT_INCH_MM, 4);
  });

  it("snaps a dragged stop to the inch grid and keeps the piece on the mat", () => {
    const piece = parseManualDraft(base).piece!;
    expect(clampStop(piece, 1.12, 1.06)).toEqual({ stopX: 1.125, stopY: 1 });
    expect(clampStop(piece, 7.8, 5.4).stopX).toBeCloseTo(5, 5);
  });

  it("fits a design inside each manual outline with the margin", () => {
    const pose = defaultSampleMatPose().pose;
    for (const kind of ["triangle", "square", "rectangle", "circle", "oval"] as const) {
      const piece = parseManualDraft({ ...base, kind, width: "3", height: "2.5" }).piece!;
      const outlineMat = manualOutline(piece);
      const shape = shapeFromManual(piece, outlineMat);
      const mapped = orientManualShape(mapShape(shape, (point) => matMmToArm(pose, point))!, pose.angleDeg);
      const outline = outlineMat.map((point) => matMmToArm(pose, point));
      const fitted = fitDesignToShape(mapped, 40, 24, 3, "centroid");
      if (kind === "triangle") expect(fitted!.rotationDeg).toBeCloseTo(pose.angleDeg, 4);
      expect(fitted, kind).not.toBeNull();
      const raw = polylinesToGcode(rectangleBorder(40, 24), fitted!, {
        power: 0.7,
        scale: "s1000",
        feed: 1800,
        travelFeed: 3000,
        z: 3,
        designWidth: 40,
        designHeight: 24,
      });
      const clipped = clipLaserGcode(raw, outline, 3);
      expect(clipped, kind).not.toMatch(/no safe burn area/);
      expect(clipped.split("\n").filter((line) => line.startsWith("G1")).length, kind).toBeGreaterThanOrEqual(4);
    }
  });

  it("remembers the last workpiece on the device", () => {
    const store = new Map<string, string>();
    const memory = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
    };
    const piece = parseManualDraft({ ...base, kind: "circle", unit: "mm", width: "50.8", height: "50.8" }).piece!;
    saveManualPiece(memory, piece);
    const loaded = loadManualPiece(memory);
    expect(loaded?.kind).toBe("circle");
    expect(loaded?.unit).toBe("mm");
    expect(loaded?.widthMm).toBeCloseTo(50.8, 5);
    expect(loaded?.stopX).toBe(1);
  });
});
