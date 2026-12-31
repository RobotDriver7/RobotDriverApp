import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { applyArmPose, attachArm, toolTipPosition } from "../src/sim/arm-mesh";

function tipFor(pose: { x: number; y: number; z: number }) {
  const scene = new THREE.Scene();
  const yaw = new THREE.Group();
  const shoulder = new THREE.Group();
  const elbow = new THREE.Group();
  const arm = attachArm(scene, yaw, shoulder, elbow);
  applyArmPose(arm.lift, yaw, shoulder, elbow, pose);
  const tip = toolTipPosition(arm.head);
  return tip;
}

describe("live arm pose", () => {
  it("puts the tool tip on the commanded X/Y/Z, including home", () => {
    for (const pose of [
      { x: 0, y: 180, z: 0 },
      { x: 0, y: 180, z: 30 },
      { x: 40, y: 160, z: 20 },
      { x: -30, y: 200, z: 10 },
      { x: 18, y: 214, z: 28 },
    ]) {
      const tip = tipFor(pose);
      expect(tip.x).toBeCloseTo(pose.x, 1);
      expect(tip.z).toBeCloseTo(pose.y, 1);
      expect(tip.y).toBeCloseTo(pose.z, 1);
    }
  });
});
