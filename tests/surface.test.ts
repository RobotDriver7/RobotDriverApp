import { describe, expect, it } from "vitest";
import { judgeM122, judgeM914 } from "../src/lib/drivers";
import { calibrationFromPicks, pointerBlockReason, pointerCommand } from "../src/lib/pointer";
import { fitMatPlane, workZFromSurface } from "../src/lib/surface";
import { DEFAULT_TOUCH_LIMITS, judgeTouchSample } from "../src/lib/touchoff";
import { detectLaserDot, paintDot, workpieceHeightFromDot } from "../src/lib/triangulate";
import { renderMat } from "../src/lib/mat-synth";
import { defaultSampleMatPose, matMmToArm } from "../src/lib/mat-pose";

describe("mat plane and work Z", () => {
  it("flags a tilted mat and adds height plus focus distance", () => {
    const flat = fitMatPlane([
      { inchX: 0, inchY: 0, arm: { x: 0, y: 160 }, z: 1.0 },
      { inchX: 8, inchY: 0, arm: { x: 200, y: 160 }, z: 1.1 },
      { inchX: 8, inchY: 6, arm: { x: 200, y: 310 }, z: 0.9 },
      { inchX: 0, inchY: 6, arm: { x: 0, y: 310 }, z: 1.0 },
    ]);
    expect(flat?.tilted).toBe(false);
    const tilted = fitMatPlane([
      { inchX: 0, inchY: 0, arm: { x: 0, y: 160 }, z: 0 },
      { inchX: 8, inchY: 0, arm: { x: 200, y: 160 }, z: 0.2 },
      { inchX: 8, inchY: 6, arm: { x: 200, y: 310 }, z: 4.5 },
      { inchX: 0, inchY: 6, arm: { x: 0, y: 310 }, z: 4.2 },
    ]);
    expect(tilted?.tilted).toBe(true);
    expect(tilted?.message).toMatch(/tilted/);
    expect(workZFromSurface(1.2, 3, 18)).toBeCloseTo(22.2, 5);
  });
});

describe("driver checks", () => {
  it("marks StallGuard supported only when the reply shows it", () => {
    expect(judgeM914(["homing sensitivity: X40 Y40 Z40", "ok"]).verdict).toBe("supported");
    expect(judgeM914(["Unknown command: M914", "ok"]).verdict).toBe("unsupported");
    expect(judgeM122(["TMC2209 X driver registers", "stallguard", "ok"]).verdict).toBe("supported");
    expect(judgeM122([], true).verdict).toBe("unsupported");
  });
});

describe("encoder touch-off", () => {
  it("stops on encoder deviation and refuses to travel past the limit", () => {
    const limits = { ...DEFAULT_TOUCH_LIMITS, expectedSurfaceZ: 2 };
    const contact = judgeTouchSample({ commandedZ: 2.4, actualZ: 2.7, stall: false }, limits, 6);
    expect(contact.kind).toBe("contact");
    const next = judgeTouchSample({ commandedZ: 3.0, actualZ: 3.02, stall: false }, limits, 6);
    expect(next).toEqual({ kind: "continue", nextZ: 2.9 });
    const abort = judgeTouchSample({ commandedZ: -2.2, actualZ: -2.2, stall: false }, limits, 6);
    expect(abort.kind).toBe("abort");
  });
});

describe("pointer mode", () => {
  it("stores the lasing threshold and defaults to the lowest visible level", () => {
    const saved = calibrationFromPicks(3, 8, "softwood");
    expect(saved?.thresholdS).toBe(3);
    expect(saved?.pointerS).toBe(5);
    expect(calibrationFromPicks(6, 4, "softwood")).toBeNull();
    expect(pointerCommand(3)).toBe("M1601 S3");
  });

  it("blocks the pointer off the mat and outside the sector", () => {
    const pose = defaultSampleMatPose().pose;
    const onMat = matMmToArm(pose, { x: 40, y: 40 });
    expect(pointerBlockReason({ pose: { ...onMat, z: 8 }, mat: pose, scrapConfirmed: false })).toBe("");
    const off = matMmToArm(pose, { x: -30, y: 40 });
    expect(pointerBlockReason({ pose: { ...off, z: 8 }, mat: pose, scrapConfirmed: true })).toMatch(/off the mat/);
    expect(pointerBlockReason({ pose: { x: 0, y: -200, z: 0 }, mat: null, scrapConfirmed: true })).toMatch(/reachable/);
  });
});

describe("laser dot height", () => {
  it("finds a compact dot and converts its shift into workpiece height", () => {
    const image = renderMat({ width: 320, height: 240 });
    paintDot(image, { x: 160, y: 120 }, 3);
    const dot = detectLaserDot(image);
    expect(dot).not.toBeNull();
    expect(Math.abs(dot!.pixel.x - 160)).toBeLessThan(3);
    expect(Math.abs(dot!.pixel.y - 120)).toBeLessThan(3);
    const cal = {
      z1: 10,
      pixel1: { x: 100, y: 80 },
      z2: 20,
      pixel2: { x: 100, y: 120 },
      capture: { x: 0, y: 200, z: 60 },
    };
    const height = workpieceHeightFromDot(cal, { x: 100, y: 80 }, { x: 100, y: 96 });
    expect(height).toBeCloseTo(-4, 5);
  });
});
