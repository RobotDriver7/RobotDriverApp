import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { applyArmPose, attachArm, toolTipPosition } from "../src/sim/arm-mesh";

function rigFor(pose: { x: number; y: number; z: number }) {
  const scene = new THREE.Scene();
  const yaw = new THREE.Group();
  const shoulder = new THREE.Group();
  const elbow = new THREE.Group();
  const arm = attachArm(scene, yaw, shoulder, elbow);
  applyArmPose(yaw, shoulder, elbow, arm.wrist, pose);
  scene.updateMatrixWorld(true);
  return { arm, shoulder, elbow };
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
      const tip = toolTipPosition(rigFor(pose).arm.head);
      expect(tip.x).toBeCloseTo(pose.x, 1);
      expect(tip.z).toBeCloseTo(pose.y, 1);
      expect(tip.y).toBeCloseTo(pose.z, 1);
    }
  });

  it("keeps the tool head level and pointing down", () => {
    const { arm } = rigFor({ x: 18, y: 214, z: 28 });
    const down = new THREE.Vector3(0, -1, 0).applyQuaternion(arm.head.getWorldQuaternion(new THREE.Quaternion()));
    expect(down.y).toBeLessThan(-0.98);
    expect(Math.abs(down.x)).toBeLessThan(0.05);
    expect(Math.abs(down.z)).toBeLessThan(0.05);
  });
});
