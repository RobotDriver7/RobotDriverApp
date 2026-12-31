import * as THREE from "three";
import { ARM_MODEL } from "../lib/kinematics";

/** Mid/light gray covers with darker joint and foot accents. Shared by the live view and the tutorial still. */
export const ARM_COVER = 0xc3c7cd;
export const ARM_JOINT = 0x8d939b;
export const ARM_ACCENT = 0x5e646c;
export const ARM_FOOT = 0x4e545c;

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

export function attachArm(
  scene: THREE.Scene,
  yaw: THREE.Group,
  shoulder: THREE.Group,
  elbow: THREE.Group,
): { beam: THREE.Mesh; wrist: THREE.Group } {
  const cover = new THREE.MeshStandardMaterial({ color: ARM_COVER, roughness: 0.52, metalness: 0.06 });
  const joint = new THREE.MeshStandardMaterial({ color: ARM_JOINT, roughness: 0.38, metalness: 0.14 });
  const accent = new THREE.MeshStandardMaterial({ color: ARM_ACCENT, roughness: 0.42, metalness: 0.12 });
  const footMat = new THREE.MeshStandardMaterial({ color: ARM_FOOT, roughness: 0.5, metalness: 0.1 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2c2c2c, roughness: 0.48, metalness: 0.08 });
  const lens = new THREE.MeshStandardMaterial({ color: 0x1a1f24, roughness: 0.22, metalness: 0.2 });

  const foot = new THREE.Mesh(new THREE.CylinderGeometry(90, 94, 10, 48), footMat);
  foot.position.y = 5;
  foot.castShadow = true;
  foot.receiveShadow = true;
  scene.add(foot);

  const base = new THREE.Mesh(new THREE.SphereGeometry(78, 40, 24), cover);
  base.scale.set(1.12, 0.38, 1.02);
  base.position.y = 24;
  base.castShadow = true;
  base.receiveShadow = true;
  scene.add(base);

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(52, 62, 22, 40), cover);
  collar.position.y = 46;
  collar.castShadow = true;
  scene.add(collar);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(58, 3.2, 10, 40), accent);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 36;
  ring.castShadow = true;
  scene.add(ring);

  const button = new THREE.Mesh(new THREE.CylinderGeometry(16, 16, 6, 32), joint);
  button.position.y = 62;
  button.castShadow = true;
  scene.add(button);

  yaw.position.y = 62;
  scene.add(yaw);
  const shoulderHousing = new THREE.Mesh(new THREE.SphereGeometry(30, 24, 16), joint);
  shoulderHousing.castShadow = true;
  yaw.add(shoulderHousing);

  shoulder.position.set(0, ARM_MODEL.shoulderHeight - 62, ARM_MODEL.shoulderRadial);
  yaw.add(shoulder);
  const upper = new THREE.Mesh(new THREE.CapsuleGeometry(17, ARM_MODEL.upper - 22, 8, 14), cover);
  upper.position.y = ARM_MODEL.upper / 2;
  upper.castShadow = true;
  shoulder.add(upper);

  elbow.position.y = ARM_MODEL.upper;
  shoulder.add(elbow);
  const elbowJoint = new THREE.Mesh(new THREE.SphereGeometry(20, 22, 16), joint);
  elbowJoint.castShadow = true;
  elbow.add(elbowJoint);
  const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(15, ARM_MODEL.forearm - 20, 8, 14), cover);
  forearm.position.y = ARM_MODEL.forearm / 2;
  forearm.castShadow = true;
  elbow.add(forearm);

  const wrist = new THREE.Group();
  wrist.position.y = ARM_MODEL.forearm;
  elbow.add(wrist);
  const wristHousing = new THREE.Mesh(new THREE.SphereGeometry(16, 20, 14), joint);
  wristHousing.castShadow = true;
  wrist.add(wristHousing);
  const head = new THREE.Mesh(new THREE.BoxGeometry(30, 24, 36), cover);
  head.position.y = -10;
  head.castShadow = true;
  wrist.add(head);
  const camera = new THREE.Mesh(new THREE.BoxGeometry(18, 10, 16), dark);
  camera.position.set(0, 8, 0);
  camera.castShadow = true;
  wrist.add(camera);
  const cameraLens = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 4, 16), lens);
  cameraLens.rotation.x = Math.PI / 2;
  cameraLens.position.set(0, 8, 9);
  wrist.add(cameraLens);
  const laser = new THREE.Mesh(new THREE.CylinderGeometry(9, 11, 28, 20), dark);
  laser.position.y = -28;
  laser.castShadow = true;
  wrist.add(laser);

  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.6, 1.4, ARM_MODEL.toolDrop, 8),
    new THREE.MeshBasicMaterial({ color: 0x7b6cff, transparent: true, opacity: 0 }),
  );
  beam.position.y = -ARM_MODEL.toolDrop / 2 - 28;
  wrist.add(beam);
  return { beam, wrist };
}
