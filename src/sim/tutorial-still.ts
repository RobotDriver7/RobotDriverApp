import * as THREE from "three";
import { ARM_MODEL } from "../lib/kinematics";
import { MAT_HEIGHT_MM, MAT_WIDTH_MM } from "../lib/mat-synth";
import type { Pose } from "../lib/protocol";
import { attachArm, matTexture } from "./arm-mesh";

function woodTexture(base: string, grain: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < 48; i++) {
    const y = (i / 48) * canvas.height + Math.sin(i * 1.7) * 6;
    ctx.strokeStyle = grain;
    ctx.globalAlpha = 0.18 + (i % 5) * 0.04;
    ctx.lineWidth = 2 + (i % 3);
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= canvas.width; x += 24) {
      ctx.lineTo(x, y + Math.sin(x * 0.02 + i) * 5);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2.4, 2.4);
  texture.anisotropy = 4;
  return texture;
}

function workpieceTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 384;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#e4c49a";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = "rgba(150, 104, 62, 0.28)";
  for (let y = 12; y < canvas.height; y += 14) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(canvas.width, y + 4);
    ctx.stroke();
  }
  const star = (cx: number, cy: number, outer: number, inner: number) => {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const radius = i % 2 === 0 ? outer : inner;
      const angle = -Math.PI / 2 + (i * Math.PI) / 5;
      const x = cx + Math.cos(angle) * radius;
      const y = cy + Math.sin(angle) * radius;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  };
  star(250, 190, 118, 48);
  ctx.strokeStyle = "#8a5a34";
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, 250, canvas.height);
  ctx.clip();
  star(250, 190, 118, 48);
  ctx.fillStyle = "#5c341c";
  ctx.fill();
  ctx.restore();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export function renderTutorialStill(canvas: HTMLCanvasElement): void {
  const width = 1152;
  const height = 864;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xf4f0e8);
  scene.fog = new THREE.Fog(0xf4f0e8, 1400, 2600);

  const camera = new THREE.PerspectiveCamera(36, width / height, 1, 4000);
  camera.position.set(360, 268, 590);
  camera.lookAt(4, 70, 150);

  scene.add(new THREE.HemisphereLight(0xfffaf2, 0xcbb79a, 0.95));
  const key = new THREE.DirectionalLight(0xfff6ea, 1.35);
  key.position.set(220, 420, 260);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.near = 20;
  key.shadow.camera.far = 1400;
  key.shadow.camera.left = -420;
  key.shadow.camera.right = 420;
  key.shadow.camera.top = 420;
  key.shadow.camera.bottom = -420;
  key.shadow.bias = -0.0004;
  key.shadow.radius = 4;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xe7f0ff, 0.45);
  fill.position.set(-260, 180, 120);
  scene.add(fill);
  const windowLight = new THREE.DirectionalLight(0xfff1d2, 0.35);
  windowLight.position.set(-80, 260, -220);
  scene.add(windowLight);

  const wall = new THREE.Mesh(
    new THREE.PlaneGeometry(1800, 900),
    new THREE.MeshStandardMaterial({ color: 0xf7f3ec, roughness: 0.96, metalness: 0 }),
  );
  wall.position.set(0, 420, -280);
  wall.receiveShadow = true;
  scene.add(wall);

  const side = new THREE.Mesh(
    new THREE.PlaneGeometry(1200, 900),
    new THREE.MeshStandardMaterial({ color: 0xefe8dc, roughness: 0.96, metalness: 0 }),
  );
  side.rotation.y = Math.PI / 2;
  side.position.set(-520, 420, 80);
  side.receiveShadow = true;
  scene.add(side);

  const windowPane = new THREE.Mesh(
    new THREE.PlaneGeometry(220, 280),
    new THREE.MeshBasicMaterial({ color: 0xfff8ea }),
  );
  windowPane.position.set(-180, 430, -278);
  scene.add(windowPane);
  const windowFrame = new THREE.Mesh(
    new THREE.BoxGeometry(236, 296, 8),
    new THREE.MeshStandardMaterial({ color: 0xd9cbb6, roughness: 0.7 }),
  );
  windowFrame.position.set(-180, 430, -282);
  scene.add(windowFrame);

  const table = new THREE.Mesh(
    new THREE.BoxGeometry(980, 28, 720),
    new THREE.MeshStandardMaterial({ map: woodTexture("#c99562", "#8d5a32"), roughness: 0.72, metalness: 0.02 }),
  );
  table.position.set(20, -16, 140);
  table.receiveShadow = true;
  table.castShadow = true;
  scene.add(table);

  const legMat = new THREE.MeshStandardMaterial({ color: 0x8a5a34, roughness: 0.7 });
  for (const [x, z] of [[-400, -140], [440, -140], [-400, 420], [440, 420]] as const) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(36, 150, 36), legMat);
    leg.position.set(x, -104, z);
    leg.castShadow = true;
    scene.add(leg);
  }

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(2200, 1800),
    new THREE.MeshStandardMaterial({ color: 0xe7dfd2, roughness: 0.94 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -180;
  floor.receiveShadow = true;
  scene.add(floor);

  const originX = -80;
  const originY = 160;
  const mat = new THREE.Mesh(
    new THREE.PlaneGeometry(MAT_WIDTH_MM, MAT_HEIGHT_MM),
    new THREE.MeshStandardMaterial({ map: matTexture(), roughness: 0.88, metalness: 0 }),
  );
  mat.rotation.x = -Math.PI / 2;
  mat.position.set(originX + MAT_WIDTH_MM / 2, 0.4, originY + MAT_HEIGHT_MM / 2);
  mat.receiveShadow = true;
  scene.add(mat);

  const workpiece = new THREE.Mesh(
    new THREE.BoxGeometry(92, 8, 70),
    [
      new THREE.MeshStandardMaterial({ color: 0xd7b48a, roughness: 0.78 }),
      new THREE.MeshStandardMaterial({ color: 0xd7b48a, roughness: 0.78 }),
      new THREE.MeshStandardMaterial({ map: workpieceTexture(), roughness: 0.7 }),
      new THREE.MeshStandardMaterial({ color: 0xc9a57c, roughness: 0.8 }),
      new THREE.MeshStandardMaterial({ color: 0xd7b48a, roughness: 0.78 }),
      new THREE.MeshStandardMaterial({ color: 0xd7b48a, roughness: 0.78 }),
    ],
  );
  workpiece.position.set(18, 4.4, 214);
  workpiece.castShadow = true;
  workpiece.receiveShadow = true;
  scene.add(workpiece);

  const yaw = new THREE.Group();
  const shoulder = new THREE.Group();
  const elbow = new THREE.Group();
  const arm = attachArm(scene, yaw, shoulder, elbow);
  poseArmOver(yaw, shoulder, elbow, arm.wrist, { x: 18, y: 214, z: 34 });

  renderer.render(scene, camera);
}

function poseArmOver(
  yaw: THREE.Group,
  shoulder: THREE.Group,
  elbow: THREE.Group,
  wrist: THREE.Group,
  pose: Pose,
): void {
  yaw.rotation.y = Math.atan2(pose.x, pose.y);
  let best = { err: Infinity, shoulder: 1.4, elbow: 2 };
  const consider = (shoulderAngle: number, elbowAngle: number) => {
    shoulder.rotation.x = shoulderAngle;
    elbow.rotation.x = elbowAngle;
    yaw.updateMatrixWorld(true);
    const tip = new THREE.Vector3(0, -ARM_MODEL.toolDrop, 0);
    wrist.localToWorld(tip);
    const wristPos = new THREE.Vector3();
    wrist.getWorldPosition(wristPos);
    const elbowPos = new THREE.Vector3();
    elbow.getWorldPosition(elbowPos);
    if (wristPos.y < 52 || elbowPos.y < 88 || tip.y < 14) return;
    const err = Math.hypot(tip.x - pose.x, tip.y - pose.z, tip.z - pose.y) + Math.max(0, 70 - elbowPos.y) * 0.15;
    if (err < best.err) best = { err, shoulder: shoulderAngle, elbow: elbowAngle };
  };
  for (let shoulderAngle = -0.4; shoulderAngle <= 1.8; shoulderAngle += 0.02) {
    for (let elbowAngle = -2.6; elbowAngle <= 2.6; elbowAngle += 0.02) consider(shoulderAngle, elbowAngle);
  }
  const shoulder0 = best.shoulder;
  const elbow0 = best.elbow;
  for (let shoulderAngle = shoulder0 - 0.03; shoulderAngle <= shoulder0 + 0.03; shoulderAngle += 0.004) {
    for (let elbowAngle = elbow0 - 0.03; elbowAngle <= elbow0 + 0.03; elbowAngle += 0.004) consider(shoulderAngle, elbowAngle);
  }
  shoulder.rotation.x = best.shoulder;
  elbow.rotation.x = best.elbow;
}
