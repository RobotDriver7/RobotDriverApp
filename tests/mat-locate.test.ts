import { describe, expect, it } from "vitest";
import {
  burnRegistrationAllowed,
  cameraModelFromCorners,
  fitTwoCornerPose,
  matMoved,
  poseChange,
  relocateFromCorners,
  thirdCornerResidual,
} from "../src/lib/mat-locate";
import { detectMat } from "../src/lib/mat";
import { defaultSampleMatPose, fitMatPose, inchToMatMm, matMmToArm, RULER_CORNERS, type MatTeachPoint } from "../src/lib/mat-pose";
import { renderPhotoMat } from "../src/lib/mat-synth";

function taught(origin: { x: number; y: number }, angleDeg: number): MatTeachPoint[] {
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return RULER_CORNERS.map((corner) => {
    const mat = inchToMatMm(corner.inchX, corner.inchY);
    return {
      inchX: corner.inchX,
      inchY: corner.inchY,
      arm: {
        x: origin.x + cos * mat.x - sin * mat.y,
        y: origin.y + sin * mat.x + cos * mat.y,
      },
    };
  });
}

describe("mat re-location", () => {
  it("solves translation and rotation from the two bottom ruler corners", () => {
    const points = taught({ x: -42, y: 168 }, 11);
    const fit = fitTwoCornerPose(points.slice(0, 2));
    expect(fit).not.toBeNull();
    expect(fit!.ok).toBe(true);
    expect(fit!.pose.angleDeg).toBeCloseTo(11, 4);
    expect(fit!.pose.origin.x).toBeCloseTo(-42, 4);
    expect(fit!.pose.origin.y).toBeCloseTo(168, 4);
    const far = matMmToArm(fit!.pose, inchToMatMm(8, 6));
    expect(Math.hypot(far.x - points[2]!.arm.x, far.y - points[2]!.arm.y)).toBeLessThan(0.05);
    expect(thirdCornerResidual(fit!, points[2]!)).toBeLessThan(0.05);
    const shifted = { ...points[2]!, arm: { x: points[2]!.arm.x + 3, y: points[2]!.arm.y } };
    expect(thirdCornerResidual(fit!, shifted)).toBeGreaterThan(2.5);
  });

  it("treats a mat shift over 1 mm or 0.5 degrees as moved", () => {
    const base = fitMatPose(taught({ x: -40, y: 170 }, 4))!;
    const small = fitMatPose(taught({ x: -39.4, y: 170.2 }, 4.2))!;
    const far = fitMatPose(taught({ x: -38.5, y: 170 }, 4))!;
    const turned = fitMatPose(taught({ x: -40, y: 170 }, 4.7))!;
    expect(matMoved(poseChange(base.pose, small.pose))).toBe(false);
    expect(poseChange(base.pose, far.pose).shiftMm).toBeGreaterThan(1);
    expect(matMoved(poseChange(base.pose, far.pose))).toBe(true);
    expect(matMoved(poseChange(base.pose, turned.pose))).toBe(true);
  });

  it("blocks a burn on a registration from an earlier session", () => {
    expect(burnRegistrationAllowed({ registeredThisSession: true, frameTraced: false, staleConfirmed: false })).toBe(true);
    expect(burnRegistrationAllowed({ registeredThisSession: false, frameTraced: false, staleConfirmed: false })).toBe(false);
    expect(burnRegistrationAllowed({ registeredThisSession: false, frameTraced: true, staleConfirmed: false })).toBe(false);
    expect(burnRegistrationAllowed({ registeredThisSession: false, frameTraced: false, staleConfirmed: true })).toBe(false);
    expect(burnRegistrationAllowed({ registeredThisSession: false, frameTraced: true, staleConfirmed: true })).toBe(true);
  });

  it("rebuilds the mat pose from camera corners at the current arm pose", () => {
    const points = taught({ x: -80, y: 160 }, 0);
    const pose = fitMatPose(points)!;
    const cornersPx = [
      { x: 40, y: 200 },
      { x: 280, y: 200 },
      { x: 280, y: 40 },
      { x: 40, y: 40 },
    ];
    const model = cameraModelFromCorners(cornersPx, pose.pose, { x: 0, y: 180, z: 60 });
    expect(model).not.toBeNull();
    const relocated = relocateFromCorners(cornersPx, model!, { x: 0, y: 180 });
    expect(relocated).not.toBeNull();
    expect(relocated!.pose.origin.x).toBeCloseTo(-80, 3);
    expect(relocated!.pose.origin.y).toBeCloseTo(160, 3);
    const shiftedCorners = cornersPx.map((corner) => ({ x: corner.x, y: corner.y }));
    const moved = relocateFromCorners(shiftedCorners, model!, { x: 10, y: 180 });
    expect(moved!.pose.origin.x).toBeCloseTo(-70, 3);
  });

  it("recovers the sample mat pose from the mock camera photo", () => {
    const photo = renderPhotoMat();
    const mat = detectMat(photo);
    expect(mat?.orientationCertain).toBe(true);
    const sample = defaultSampleMatPose();
    const model = cameraModelFromCorners(mat!.cornersPx, sample.pose, { x: 0, y: 180, z: 0 });
    expect(model).not.toBeNull();
    const fit = relocateFromCorners(mat!.cornersPx, model!, { x: 0, y: 180 });
    expect(fit?.ok).toBe(true);
    expect(poseChange(sample.pose, fit!.pose).shiftMm).toBeLessThan(1);
    expect(poseChange(sample.pose, fit!.pose).angleDeg).toBeLessThan(0.5);
  });
});
