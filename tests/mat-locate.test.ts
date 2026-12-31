import { describe, expect, it } from "vitest";
import {
  burnRegistrationAllowed,
  cameraModelFromCorners,
  captureZUsable,
  fitTwoCornerPose,
  jobRegistrationCurrent,
  matMoved,
  poseChange,
  parseWristDeg,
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
    const relocated = relocateFromCorners(cornersPx, model!, { x: 0, y: 180, z: 60 });
    expect(relocated).not.toBeNull();
    expect(relocated!.pose.origin.x).toBeCloseTo(-80, 3);
    expect(relocated!.pose.origin.y).toBeCloseTo(160, 3);
    const shiftedCorners = cornersPx.map((corner) => ({ x: corner.x, y: corner.y }));
    const moved = relocateFromCorners(shiftedCorners, model!, { x: 0, y: 190, z: 60 });
    expect(moved!.pose.origin.y).toBeCloseTo(170, 3);
  });

  it("recovers the sample mat pose from the mock camera photo", () => {
    const photo = renderPhotoMat();
    const mat = detectMat(photo);
    expect(mat?.orientationCertain).toBe(true);
    const sample = defaultSampleMatPose();
    const model = cameraModelFromCorners(mat!.cornersPx, sample.pose, { x: 0, y: 180, z: 0 });
    expect(model).not.toBeNull();
    const fit = relocateFromCorners(mat!.cornersPx, model!, { x: 0, y: 180, z: 0 });
    expect(fit?.ok).toBe(true);
    expect(poseChange(sample.pose, fit!.pose).shiftMm).toBeLessThan(1);
    expect(poseChange(sample.pose, fit!.pose).angleDeg).toBeLessThan(0.5);
  });

  it("lets the first Bluetooth job burn after one manual relocation", () => {
    const fresh = { sessionToken: "s1", jobToken: "j1", registeredSession: "", registeredJob: "" };
    expect(jobRegistrationCurrent(fresh)).toBe(false);
    const located = { ...fresh, registeredSession: "s1", registeredJob: "j1" };
    expect(jobRegistrationCurrent(located)).toBe(true);
  });

  it("requires a new relocation for the next job", () => {
    const burned = { sessionToken: "s1", jobToken: "j2", registeredSession: "s1", registeredJob: "j1" };
    expect(jobRegistrationCurrent(burned)).toBe(false);
    expect(jobRegistrationCurrent({ ...burned, registeredJob: "j2" })).toBe(true);
  });

  it("invalidates the registration after a reconnect", () => {
    const before = { sessionToken: "s1", jobToken: "j1", registeredSession: "s1", registeredJob: "j1" };
    expect(jobRegistrationCurrent(before)).toBe(true);
    const after = { sessionToken: "s2", jobToken: "j2", registeredSession: "s1", registeredJob: "j1" };
    expect(jobRegistrationCurrent(after)).toBe(false);
  });

  it("invalidates the registration after a position-estimate reset", () => {
    const located = { sessionToken: "s1", jobToken: "j1", registeredSession: "s1", registeredJob: "j1" };
    expect(jobRegistrationCurrent(located)).toBe(true);
    expect(jobRegistrationCurrent({ ...located, registeredSession: "", registeredJob: "" })).toBe(false);
  });

  it("keeps the same job registration when returning to preview", () => {
    const preview = { sessionToken: "s1", jobToken: "j1", registeredSession: "s1", registeredJob: "j1" };
    expect(jobRegistrationCurrent(preview)).toBe(true);
  });

  it("reads a wrist angle and ignores a pose reply", () => {
    expect(parseWristDeg("COORD- X:0.00 Y:180.00 Z:30.00")).toBeNull();
    expect(parseWristDeg("W:12.5")).toBe(12.5);
    expect(parseWristDeg("WRIST= -4")).toBe(-4);
  });

  it("maps camera corners after a yaw, position, or wrist change and rejects a Z change", () => {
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
    const shifted = relocateFromCorners(cornersPx, model!, { x: 0, y: 200, z: 60 });
    expect(shifted!.pose.origin.y).toBeCloseTo(180, 3);

    const yawedPose = { x: 180, y: 0, z: 60 };
    const yawed = relocateFromCorners(cornersPx, model!, yawedPose);
    expect(yawed).not.toBeNull();
    const captureCorner = matMmToArm(pose.pose, inchToMatMm(0, 0));
    const offset = { x: captureCorner.x - 0, y: captureCorner.y - 180 };
    const turned = { x: yawedPose.x - offset.y, y: yawedPose.y + offset.x };
    expect(yawed!.pose.origin.x).toBeCloseTo(turned.x, 2);
    expect(yawed!.pose.origin.y).toBeCloseTo(turned.y, 2);

    const wrist = relocateFromCorners(cornersPx, model!, { x: 0, y: 180, z: 60, wristDeg: 90 });
    expect(wrist).not.toBeNull();
    expect(wrist!.pose.origin.x).toBeCloseTo(0 - (captureCorner.y - 180), 2);
    expect(wrist!.pose.origin.y).toBeCloseTo(180 + (captureCorner.x - 0), 2);

    expect(captureZUsable(60, 61.5)).toBe(true);
    expect(captureZUsable(60, 63)).toBe(false);
    expect(relocateFromCorners(cornersPx, model!, { x: 0, y: 180, z: 66 })).toBeNull();
  });

  it("rejects a skewed camera mat instead of treating it as located", () => {
    const points = taught({ x: -80, y: 160 }, 0);
    const pose = fitMatPose(points)!;
    const cornersPx = [
      { x: 40, y: 200 },
      { x: 280, y: 200 },
      { x: 250, y: 40 },
      { x: 40, y: 40 },
    ];
    const model = cameraModelFromCorners(
      [
        { x: 40, y: 200 },
        { x: 280, y: 200 },
        { x: 280, y: 40 },
        { x: 40, y: 40 },
      ],
      pose.pose,
      { x: 0, y: 180, z: 60 },
    );
    expect(relocateFromCorners(cornersPx, model!, { x: 0, y: 180, z: 60 })).toBeNull();
  });
});
