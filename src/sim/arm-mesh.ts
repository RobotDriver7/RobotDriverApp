import * as THREE from "three";
import { ARM_MODEL } from "../lib/kinematics";
import type { Pose } from "../lib/protocol";

/** Mid/light gray covers with darker joint and foot accents. Shared by the live view and the tutorial still. */
export const ARM_COVER = 0xc3c7cd;
export const ARM_JOINT = 0x8d939b;
export const ARM_ACCENT = 0x5e646c;
export const ARM_FOOT = 0x4e545c;

/** Link plane height at Z0. The column lifts this plane with the commanded Z. */
export const ARM_PLANE_Z0 = 88;
const TOOL_HANG = ARM_PLANE_Z0;

export function matTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 384;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#2f9a55";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = "rgba(232, 245, 228, 0.55)";
  ctx.lineWidth = 1;
  const stepX = canvas.width / 8;
  const stepY = canvas.height / 6;
  for (let x = 0; x <= 8; x++) {
    ctx.beginPath();
    ctx.moveTo(x * stepX, 0);
    ctx.lineTo(x * stepX, canvas.height);
    ctx.stroke();
  }
  for (let y = 0; y <= 6; y++) {
    ctx.beginPath();
    ctx.moveTo(0, y * stepY);
    ctx.lineTo(canvas.width, y * stepY);
    ctx.stroke();
  }
  ctx.fillStyle = "rgba(255,255,255,0.82)";
  ctx.fillRect(0, canvas.height - 18, canvas.width, 18);
  ctx.fillStyle = "#1d4d32";
  ctx.font = "12px sans-serif";
  for (let inch = 0; inch <= 8; inch++) ctx.fillText(String(inch), inch * stepX + 3, canvas.height - 5);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 2;
  return texture;
}

function shadow(mesh: THREE.Mesh): THREE.Mesh {
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Horizontal link cover with a flat top, spanning from this joint to the next. */
function linkCover(length: number, width: number, height: number, material: THREE.Material): THREE.Mesh {
  const mesh = shadow(new THREE.Mesh(new THREE.BoxGeometry(width, height, Math.max(16, length - 18)), material));
  mesh.position.z = length / 2;
  return mesh;
}

function jointCover(radius: number, height: number, material: THREE.Material): THREE.Mesh {
  return shadow(new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 32), material));
}

export interface ArmRig {
  beam: THREE.Mesh;
  wrist: THREE.Group;
  head: THREE.Group;
  lift: THREE.Group;
}

export function attachArm(
  scene: THREE.Scene,
  yaw: THREE.Group,
  shoulder: THREE.Group,
  elbow: THREE.Group,
): ArmRig {
  const cover = new THREE.MeshStandardMaterial({ color: ARM_COVER, roughness: 0.5, metalness: 0.06 });
  const joint = new THREE.MeshStandardMaterial({ color: ARM_JOINT, roughness: 0.38, metalness: 0.14 });
  const accent = new THREE.MeshStandardMaterial({ color: ARM_ACCENT, roughness: 0.42, metalness: 0.12 });
  const footMat = new THREE.MeshStandardMaterial({ color: ARM_FOOT, roughness: 0.5, metalness: 0.1 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2c2c2c, roughness: 0.48, metalness: 0.08 });
  const lens = new THREE.MeshStandardMaterial({ color: 0x1a1f24, roughness: 0.22, metalness: 0.2 });

  const foot = shadow(new THREE.Mesh(new THREE.CylinderGeometry(92, 96, 12, 48), footMat));
  foot.position.y = 6;
  scene.add(foot);

  const base = shadow(new THREE.Mesh(new THREE.SphereGeometry(80, 40, 24), cover));
  base.scale.set(1.14, 0.36, 1.04);
  base.position.y = 26;
  scene.add(base);

  const baseRing = shadow(new THREE.Mesh(new THREE.TorusGeometry(78, 3.4, 10, 48), accent));
  baseRing.rotation.x = Math.PI / 2;
  baseRing.position.y = 16;
  scene.add(baseRing);

  const button = shadow(new THREE.Mesh(new THREE.CylinderGeometry(11, 11, 5, 28), joint));
  button.rotation.x = Math.PI / 2;
  button.position.set(0, 28, 78);
  scene.add(button);

  const sleeve = shadow(new THREE.Mesh(new THREE.CylinderGeometry(36, 40, 36, 36), cover));
  sleeve.position.y = 48;
  scene.add(sleeve);

  const lift = new THREE.Group();
  scene.add(lift);
  const column = shadow(new THREE.Mesh(new THREE.CylinderGeometry(28, 30, ARM_PLANE_Z0 - 36, 36), cover));
  column.position.y = (ARM_PLANE_Z0 + 36) / 2;
  lift.add(column);

  yaw.position.y = ARM_PLANE_Z0;
  lift.add(yaw);

  shoulder.position.set(0, 0, 0);
  yaw.add(shoulder);
  shoulder.add(jointCover(26, 28, joint));
  shoulder.add(linkCover(ARM_MODEL.upper, 36, 22, cover));
  const shoulderCap = shadow(new THREE.Mesh(new THREE.BoxGeometry(36, 8, ARM_MODEL.upper - 28), cover));
  shoulderCap.position.set(0, 12, ARM_MODEL.upper / 2);
  shoulder.add(shoulderCap);

  elbow.position.z = ARM_MODEL.upper;
  shoulder.add(elbow);
  elbow.add(jointCover(22, 26, joint));
  elbow.add(linkCover(ARM_MODEL.forearm, 32, 20, cover));
  const forearmCap = shadow(new THREE.Mesh(new THREE.BoxGeometry(32, 8, ARM_MODEL.forearm - 28), cover));
  forearmCap.position.set(0, 11, ARM_MODEL.forearm / 2);
  elbow.add(forearmCap);

  const wrist = new THREE.Group();
  wrist.position.z = ARM_MODEL.forearm;
  elbow.add(wrist);
  wrist.add(jointCover(18, 24, joint));

  const head = new THREE.Group();
  wrist.add(head);
  const neck = shadow(new THREE.Mesh(new THREE.CylinderGeometry(13, 15, 18, 24), joint));
  neck.position.y = -9;
  head.add(neck);
  const headShell = shadow(new THREE.Mesh(new THREE.BoxGeometry(34, 28, 38), cover));
  headShell.position.y = -32;
  head.add(headShell);
  const camera = shadow(new THREE.Mesh(new THREE.BoxGeometry(20, 12, 8), dark));
  camera.position.set(0, -30, 20);
  head.add(camera);
  const cameraLens = shadow(new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 4, 16), lens));
  cameraLens.rotation.x = Math.PI / 2;
  cameraLens.position.set(0, -30, 25);
  head.add(cameraLens);
  const laserLength = TOOL_HANG - 46;
  const laser = shadow(new THREE.Mesh(new THREE.CylinderGeometry(8, 11, laserLength, 20), dark));
  laser.position.y = -46 - laserLength / 2;
  head.add(laser);

  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.6, 1.4, ARM_MODEL.toolDrop, 8),
    new THREE.MeshBasicMaterial({ color: 0x7b6cff, transparent: true, opacity: 0 }),
  );
  beam.position.y = -TOOL_HANG - ARM_MODEL.toolDrop / 2;
  head.add(beam);
  return { beam, wrist, head, lift };
}

/**
 * Place the tool tip on the commanded pose.
 * Z lifts the column. The two links stay horizontal and fold in the plane, and the head hangs straight down.
 */
export function applyArmPose(
  lift: THREE.Group,
  yaw: THREE.Group,
  shoulder: THREE.Group,
  elbow: THREE.Group,
  pose: Pose,
): number {
  const L1 = ARM_MODEL.upper;
  const L2 = ARM_MODEL.forearm;
  const radial = Math.hypot(pose.x, pose.y);
  const maxReach = L1 + L2 - 0.5;
  const minReach = Math.abs(L1 - L2) + 0.5;
  const reach = Math.min(maxReach, Math.max(minReach, radial || minReach));
  const cosElbow = (L1 * L1 + L2 * L2 - reach * reach) / (2 * L1 * L2);
  const elbowInterior = Math.acos(Math.min(1, Math.max(-1, cosElbow)));
  const cosShoulder = (L1 * L1 + reach * reach - L2 * L2) / (2 * L1 * reach);
  const shoulderOffset = Math.acos(Math.min(1, Math.max(-1, cosShoulder)));
  const yawAngle = Math.atan2(pose.x, pose.y);

  lift.position.y = pose.z;
  yaw.rotation.y = yawAngle;
  shoulder.rotation.y = -shoulderOffset;
  elbow.rotation.y = Math.PI - elbowInterior;
  shoulder.rotation.x = 0;
  elbow.rotation.x = 0;
  return yawAngle;
}

export function toolTipPosition(head: THREE.Group): THREE.Vector3 {
  head.updateMatrixWorld(true);
  const tip = new THREE.Vector3(0, -TOOL_HANG, 0);
  head.localToWorld(tip);
  return tip;
}
