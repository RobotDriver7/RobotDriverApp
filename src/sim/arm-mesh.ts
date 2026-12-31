import * as THREE from "three";
import { ARM_MODEL } from "../lib/kinematics";
import type { Pose } from "../lib/protocol";

/** Mid/light gray covers with darker joint and foot accents. Shared by the live view and the tutorial still. */
export const ARM_COVER = 0xc3c7cd;
export const ARM_JOINT = 0x8d939b;
export const ARM_ACCENT = 0x5e646c;
export const ARM_FOOT = 0x4e545c;

/**
 * Visual shoulder axis. The firmware fit measures Z from its own plane; the
 * photographed arm carries the shoulder on top of the base, so the view uses
 * that height and solves the same two links to the commanded tool point.
 */
export const SHOULDER_HEIGHT = 96;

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

/** Flattened rounded cover from this joint to the next, along local +Y. */
function linkCover(length: number, radius: number, material: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  const body = shadow(new THREE.Mesh(new THREE.BoxGeometry(radius * 1.85, Math.max(12, length - radius * 1.15), radius * 1.05), material));
  body.position.y = length / 2;
  group.add(body);
  for (const along of [radius * 0.35, length - radius * 0.35]) {
    const cap = shadow(new THREE.Mesh(new THREE.SphereGeometry(radius * 0.92, 22, 16), material));
    cap.scale.set(1.02, 0.78, 0.62);
    cap.position.y = along;
    group.add(cap);
  }
  return group;
}

function jointCap(radius: number, width: number, material: THREE.Material): THREE.Mesh {
  const mesh = shadow(new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 36), material));
  mesh.rotation.z = Math.PI / 2;
  return mesh;
}

function addParallelRods(parent: THREE.Group, length: number, material: THREE.Material): void {
  const rodLength = Math.max(12, length - 10);
  for (const side of [-13, 13]) {
    const rod = shadow(new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, rodLength, 10), material));
    rod.position.set(side, length / 2, -14);
    parent.add(rod);
    for (const along of [6, length - 6]) {
      const pin = shadow(new THREE.Mesh(new THREE.SphereGeometry(3, 12, 8), material));
      pin.position.set(side, along, -14);
      parent.add(pin);
    }
  }
}

function ventSlots(material: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  for (let i = 0; i < 18; i++) {
    const slot = shadow(new THREE.Mesh(new THREE.BoxGeometry(1.6, 8, 1.2), material));
    const angle = (i / 18) * Math.PI * 2;
    slot.position.set(0, Math.sin(angle) * 13, Math.cos(angle) * 13);
    slot.rotation.x = angle;
    group.add(slot);
  }
  return group;
}

export interface ArmRig {
  beam: THREE.Mesh;
  wrist: THREE.Group;
  head: THREE.Group;
}

export function attachArm(
  scene: THREE.Scene,
  yaw: THREE.Group,
  shoulder: THREE.Group,
  elbow: THREE.Group,
): ArmRig {
  const cover = new THREE.MeshStandardMaterial({ color: ARM_COVER, roughness: 0.46, metalness: 0.04 });
  const joint = new THREE.MeshStandardMaterial({ color: ARM_JOINT, roughness: 0.34, metalness: 0.12 });
  const accent = new THREE.MeshStandardMaterial({ color: ARM_ACCENT, roughness: 0.4, metalness: 0.1 });
  const footMat = new THREE.MeshStandardMaterial({ color: ARM_FOOT, roughness: 0.52, metalness: 0.08 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2c3034, roughness: 0.44, metalness: 0.08 });
  const lens = new THREE.MeshStandardMaterial({ color: 0x171b1f, roughness: 0.22, metalness: 0.18 });
  const rodMat = new THREE.MeshStandardMaterial({ color: 0xc5c9cf, roughness: 0.28, metalness: 0.42 });

  const foot = shadow(new THREE.Mesh(new THREE.CylinderGeometry(90, 94, 8, 64), footMat));
  foot.scale.z = 0.96;
  foot.position.y = 4;
  scene.add(foot);

  const skirt = shadow(new THREE.Mesh(new THREE.CylinderGeometry(78, 86, 26, 56), cover));
  skirt.scale.z = 0.96;
  skirt.position.y = 18;
  scene.add(skirt);
  const skirtLip = shadow(new THREE.Mesh(new THREE.TorusGeometry(80, 5, 10, 48), cover));
  skirtLip.rotation.x = Math.PI / 2;
  skirtLip.scale.z = 0.96;
  skirtLip.position.y = 30;
  scene.add(skirtLip);

  const base = shadow(new THREE.Mesh(new THREE.CylinderGeometry(64, 70, 34, 56), cover));
  base.scale.z = 0.98;
  base.position.y = 46;
  scene.add(base);
  const crown = shadow(new THREE.Mesh(new THREE.SphereGeometry(64, 40, 20), cover));
  crown.scale.set(1, 0.28, 0.98);
  crown.position.y = 60;
  scene.add(crown);

  const button = shadow(new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 4, 28), joint));
  button.rotation.x = Math.PI / 2;
  button.position.set(0, 46, 66);
  scene.add(button);

  yaw.position.y = 0;
  scene.add(yaw);

  const shoulderHousing = shadow(new THREE.Mesh(new THREE.SphereGeometry(46, 36, 24), cover));
  shoulderHousing.scale.set(0.92, 1.18, 1.28);
  shoulderHousing.position.set(0, 78, 36);
  yaw.add(shoulderHousing);
  const shoulderNeck = shadow(new THREE.Mesh(new THREE.CylinderGeometry(40, 52, 36, 36), cover));
  shoulderNeck.position.set(0, 58, 16);
  yaw.add(shoulderNeck);

  const shoulderBridge = shadow(new THREE.Mesh(new THREE.SphereGeometry(30, 28, 18), cover));
  shoulderBridge.scale.set(1.15, 1.05, 1.05);
  shoulderBridge.position.set(0, SHOULDER_HEIGHT, ARM_MODEL.shoulderRadial);
  yaw.add(shoulderBridge);

  const sideCap = jointCap(24, 8, joint);
  sideCap.position.set(-40, SHOULDER_HEIGHT, ARM_MODEL.shoulderRadial);
  yaw.add(sideCap);
  const vents = ventSlots(accent);
  vents.position.set(-45, SHOULDER_HEIGHT, ARM_MODEL.shoulderRadial);
  yaw.add(vents);

  shoulder.position.set(0, SHOULDER_HEIGHT, ARM_MODEL.shoulderRadial);
  yaw.add(shoulder);
  shoulder.add(jointCap(22, 52, joint));
  const shoulderShell = shadow(new THREE.Mesh(new THREE.SphereGeometry(24, 28, 18), cover));
  shoulderShell.scale.set(1.15, 1, 0.85);
  shoulder.add(shoulderShell);
  shoulder.add(linkCover(ARM_MODEL.upper, 17, cover));
  addParallelRods(shoulder, ARM_MODEL.upper, rodMat);

  elbow.position.y = ARM_MODEL.upper;
  shoulder.add(elbow);
  elbow.add(jointCap(19, 46, joint));
  const elbowShell = shadow(new THREE.Mesh(new THREE.SphereGeometry(20, 26, 16), cover));
  elbowShell.scale.set(1.12, 1, 0.82);
  elbow.add(elbowShell);
  elbow.add(linkCover(ARM_MODEL.forearm, 15, cover));

  addParallelRods(elbow, ARM_MODEL.forearm, rodMat);

  const wrist = new THREE.Group();
  wrist.position.y = ARM_MODEL.forearm;
  elbow.add(wrist);
  wrist.add(jointCap(17, 40, joint));
  const wristShell = shadow(new THREE.Mesh(new THREE.SphereGeometry(18, 24, 16), cover));
  wristShell.scale.set(1.08, 1, 0.8);
  wrist.add(wristShell);

  const head = new THREE.Group();
  wrist.add(head);
  const neck = shadow(new THREE.Mesh(new THREE.CylinderGeometry(10, 12, 14, 20), joint));
  neck.position.y = -8;
  head.add(neck);
  const housing = shadow(new THREE.Mesh(new THREE.BoxGeometry(28, 26, 32), dark));
  housing.position.y = -26;
  head.add(housing);
  for (let fin = 0; fin < 5; fin++) {
    const rib = shadow(new THREE.Mesh(new THREE.BoxGeometry(30, 1.2, 32), accent));
    rib.position.y = -16 - fin * 4;
    head.add(rib);
  }
  const fan = shadow(new THREE.Mesh(new THREE.CylinderGeometry(7, 7, 3, 20), accent));
  fan.rotation.z = Math.PI / 2;
  fan.position.set(16, -26, 0);
  head.add(fan);
  const nozzle = shadow(new THREE.Mesh(new THREE.CylinderGeometry(4.5, 6.5, 14, 16), dark));
  nozzle.position.y = -44;
  head.add(nozzle);
  const nozzleTip = shadow(new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 3, 12), lens));
  nozzleTip.position.y = -52;
  head.add(nozzleTip);

  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.6, 1.4, ARM_MODEL.toolDrop, 8),
    new THREE.MeshBasicMaterial({ color: 0x7b6cff, transparent: true, opacity: 0 }),
  );
  beam.position.y = -54 - ARM_MODEL.toolDrop / 2;
  head.add(beam);
  return { beam, wrist, head };
}

interface LinkSolution {
  yaw: number;
  shoulder: number;
  elbow: number;
}

/** Two-link pitch that puts the wrist on the tool point, with the head hanging below the wrist. */
function solveLinks(pose: Pose): LinkSolution {
  const yaw = Math.atan2(pose.x, pose.y);
  const radial = Math.hypot(pose.x, pose.y);
  const wristZ = pose.z + 54;
  const dx = radial - ARM_MODEL.shoulderRadial;
  const dz = wristZ - SHOULDER_HEIGHT;
  const dist = Math.hypot(dx, dz) || 1;
  const maxReach = ARM_MODEL.upper + ARM_MODEL.forearm - 0.5;
  const minReach = Math.abs(ARM_MODEL.upper - ARM_MODEL.forearm) + 0.5;
  const reach = Math.min(maxReach, Math.max(minReach, dist));
  const scale = reach / dist;
  const tx = dx * scale;
  const tz = dz * scale;
  const span = Math.hypot(tx, tz);

  const cosElbow =
    (ARM_MODEL.upper * ARM_MODEL.upper + ARM_MODEL.forearm * ARM_MODEL.forearm - span * span) /
    (2 * ARM_MODEL.upper * ARM_MODEL.forearm);
  const elbow = Math.PI - Math.acos(Math.min(1, Math.max(-1, cosElbow)));
  const cosShoulder =
    (ARM_MODEL.upper * ARM_MODEL.upper + span * span - ARM_MODEL.forearm * ARM_MODEL.forearm) /
    (2 * ARM_MODEL.upper * span);
  const shoulder = Math.atan2(tz, tx) + Math.acos(Math.min(1, Math.max(-1, cosShoulder)));
  return { yaw, shoulder, elbow };
}

/**
 * Base yaw from atan2. Shoulder and elbow pitches come from inverse kinematics
 * to the commanded X/Y/Z. The head counter-rotates so the tool stays level.
 */
export function applyArmPose(
  yaw: THREE.Group,
  shoulder: THREE.Group,
  elbow: THREE.Group,
  wrist: THREE.Group,
  pose: Pose,
): number {
  const joints = solveLinks(pose);
  yaw.rotation.y = joints.yaw;
  shoulder.rotation.x = Math.PI / 2 - joints.shoulder;
  elbow.rotation.x = joints.elbow;
  wrist.rotation.x = -(shoulder.rotation.x + elbow.rotation.x);
  return joints.yaw;
}

export function toolTipPosition(head: THREE.Group): THREE.Vector3 {
  head.updateMatrixWorld(true);
  const tip = new THREE.Vector3(0, -54, 0);
  head.localToWorld(tip);
  return tip;
}
