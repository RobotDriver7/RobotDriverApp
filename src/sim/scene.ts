import * as THREE from "three";
import { sampleEnvelope } from "../lib/envelope";
import { ARM_MODEL, inverseKinematics } from "../lib/kinematics";
import { MAT_HEIGHT_MM, MAT_WIDTH_MM } from "../lib/mat-synth";
import type { Pose } from "../lib/protocol";
import { sceneQuality } from "../lib/scene-quality";
import type { SimulatedPath } from "../lib/toolpath";

export { sceneQuality } from "../lib/scene-quality";

export type SceneView = "top" | "front" | "iso";

const MIN_RADIUS = 280;
const MAX_RADIUS = 920;
const MIN_PHI = 0.12;
const MAX_PHI = 1.42;

function matTexture(): THREE.CanvasTexture {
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

export class ArmScene {
  readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly yaw = new THREE.Group();
  private readonly shoulder = new THREE.Group();
  private readonly elbow = new THREE.Group();
  private readonly beam: THREE.Mesh;
  private readonly pathGroup = new THREE.Group();
  private readonly burnGroup = new THREE.Group();
  private readonly envelopeGroup = new THREE.Group();
  private readonly matGroup = new THREE.Group();
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private theta = 0;
  private phi = 0.18;
  private radius = 640;
  private target = new THREE.Vector3(0, 8, 150);
  private pinchStart = 0;
  private radiusStart = 640;
  private envelopeZ = Number.NaN;
  private dark = true;

  readonly quality: "high" | "low";
  private idle = false;
  private restYaw = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.quality = sceneQuality();
    const low = this.quality === "low";
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !low, alpha: false, powerPreference: low ? "low-power" : "default" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, low ? 1 : 1.75));
    this.renderer.shadowMap.enabled = !low;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.camera = new THREE.PerspectiveCamera(42, 1, 1, 4000);
    this.scene.add(new THREE.HemisphereLight(0xf7f4ee, 0x5c564c, low ? 1.15 : 0.72));
    const key = new THREE.DirectionalLight(0xfff6ea, low ? 0.95 : 1.15);
    key.position.set(180, 280, 140);
    key.castShadow = !low;
    key.shadow.mapSize.set(low ? 256 : 1024, low ? 256 : 1024);
    key.shadow.camera.near = 20;
    key.shadow.camera.far = 900;
    key.shadow.camera.left = -280;
    key.shadow.camera.right = 280;
    key.shadow.camera.top = 280;
    key.shadow.camera.bottom = -280;
    key.shadow.radius = 5;
    key.shadow.bias = -0.0008;
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0xd7e2ff, low ? 0.28 : 0.42);
    fill.position.set(-170, 130, 90);
    this.scene.add(fill);
    const rim = new THREE.DirectionalLight(0x8d7cff, 0.22);
    rim.position.set(-60, 110, -160);
    this.scene.add(rim);
    this.applyTheme(true);

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(480, low ? 28 : 48),
      new THREE.MeshStandardMaterial({ color: 0x2a3038, roughness: 0.94, metalness: 0 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.6;
    floor.receiveShadow = true;
    this.scene.add(floor);
    const contact = new THREE.Mesh(
      new THREE.CircleGeometry(96, 32),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: low ? 0.28 : 0.18, depthWrite: false }),
    );
    contact.rotation.x = -Math.PI / 2;
    contact.position.y = 0.02;
    this.scene.add(contact);

    const white = new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.58, metalness: 0.04 });
    const joint = new THREE.MeshStandardMaterial({ color: 0xe7e1d6, roughness: 0.34, metalness: 0.16 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x2c2c2c, roughness: 0.48, metalness: 0.08 });
    const lens = new THREE.MeshStandardMaterial({ color: 0x1a1f24, roughness: 0.22, metalness: 0.2 });

    const base = new THREE.Mesh(new THREE.CylinderGeometry(82, 88, 34, 48), white);
    base.position.y = 17;
    base.castShadow = true;
    base.receiveShadow = true;
    this.scene.add(base);
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(54, 60, 26, 40), white);
    collar.position.y = 46;
    collar.castShadow = true;
    this.scene.add(collar);
    const button = new THREE.Mesh(new THREE.CylinderGeometry(16, 16, 6, 32), joint);
    button.position.y = 62;
    button.castShadow = true;
    this.scene.add(button);

    this.yaw.position.y = 62;
    this.scene.add(this.yaw);
    const shoulderHousing = new THREE.Mesh(new THREE.SphereGeometry(30, 24, 16), joint);
    shoulderHousing.castShadow = true;
    this.yaw.add(shoulderHousing);

    this.shoulder.position.set(0, ARM_MODEL.shoulderHeight - 62, ARM_MODEL.shoulderRadial);
    this.yaw.add(this.shoulder);
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(17, ARM_MODEL.upper - 22, 8, 14), white);
    upper.position.y = ARM_MODEL.upper / 2;
    upper.castShadow = true;
    this.shoulder.add(upper);

    this.elbow.position.y = ARM_MODEL.upper;
    this.shoulder.add(this.elbow);
    const elbowJoint = new THREE.Mesh(new THREE.SphereGeometry(20, 22, 16), joint);
    elbowJoint.castShadow = true;
    this.elbow.add(elbowJoint);
    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(15, ARM_MODEL.forearm - 20, 8, 14), white);
    forearm.position.y = ARM_MODEL.forearm / 2;
    forearm.castShadow = true;
    this.elbow.add(forearm);

    const wrist = new THREE.Group();
    wrist.position.y = ARM_MODEL.forearm;
    this.elbow.add(wrist);
    const wristHousing = new THREE.Mesh(new THREE.SphereGeometry(16, 20, 14), joint);
    wristHousing.castShadow = true;
    wrist.add(wristHousing);
    const head = new THREE.Mesh(new THREE.BoxGeometry(30, 24, 36), white);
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

    this.beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.6, 1.4, ARM_MODEL.toolDrop, 8),
      new THREE.MeshBasicMaterial({ color: 0x7b6cff, transparent: true, opacity: 0 }),
    );
    this.beam.position.y = -ARM_MODEL.toolDrop / 2 - 28;
    wrist.add(this.beam);

    this.scene.add(this.matGroup);
    this.setMatPose(-80, 160, 0);
    this.scene.add(this.envelopeGroup);
    this.scene.add(this.pathGroup);
    this.scene.add(this.burnGroup);
    this.setEnvelopeZ(0);
    this.bindOrbit();
    this.resize();
    this.setView("top");
    this.setPose({ x: 0, y: 180, z: 0 }, false, 0);
  }

  setMatPose(originX: number, originY: number, angleDeg: number): void {
    this.clearGroup(this.matGroup);
    const mat = new THREE.Mesh(
      new THREE.PlaneGeometry(MAT_WIDTH_MM, MAT_HEIGHT_MM),
      new THREE.MeshStandardMaterial({ map: matTexture(), roughness: 0.9, metalness: 0 }),
    );
    mat.rotation.x = Math.PI / 2;
    mat.receiveShadow = true;
    const rad = (angleDeg * Math.PI) / 180;
    const cx = originX + Math.cos(rad) * (MAT_WIDTH_MM / 2) - Math.sin(rad) * (MAT_HEIGHT_MM / 2);
    const cy = originY + Math.sin(rad) * (MAT_WIDTH_MM / 2) + Math.cos(rad) * (MAT_HEIGHT_MM / 2);
    this.matGroup.position.set(cx, 0.08, cy);
    this.matGroup.rotation.y = -rad;
    this.matGroup.add(mat);
  }

  applyTheme(dark: boolean): void {
    this.dark = dark;
    this.scene.background = new THREE.Color(dark ? 0x12151a : 0xe7e1d6);
    const z = Number.isFinite(this.envelopeZ) ? this.envelopeZ : 0;
    this.envelopeZ = Number.NaN;
    this.setEnvelopeZ(z);
  }

  resize(): void {
    const width = this.canvas.clientWidth || 320;
    const height = this.canvas.clientHeight || 280;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  setView(view: SceneView): void {
    if (view === "top") {
      this.theta = 0;
      this.phi = 0.16;
      this.radius = 680;
      this.target.set(0, 0, 90);
    } else if (view === "front") {
      this.theta = 0;
      this.phi = 1.22;
      this.radius = 620;
      this.target.set(0, 40, 120);
    } else {
      this.theta = 0.7;
      this.phi = 1.02;
      this.radius = 640;
      this.target.set(0, 36, 120);
    }
    this.clampView();
  }

  setEnvelopeZ(z: number, burnZ = z): void {
    if (Math.abs(z - this.envelopeZ) < 0.05 && Math.abs(burnZ - this.burnEnvelopeZ) < 0.05) return;
    this.envelopeZ = z;
    this.burnEnvelopeZ = burnZ;
    this.clearGroup(this.envelopeGroup);
    const samples = sampleEnvelope(z, 3);
    if (samples.length < 2) return;
    const shade = new THREE.Mesh(
      new THREE.CircleGeometry(450, 64),
      new THREE.MeshBasicMaterial({
        color: this.dark ? 0x3a1512 : 0x8d3b32,
        transparent: true,
        opacity: 0.12,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    shade.rotation.x = -Math.PI / 2;
    shade.position.y = 0.15;
    this.envelopeGroup.add(shade);
    this.drawSlice(samples, z, 0xff7a33, 0.16);
    if (Math.abs(burnZ - z) > 0.5) {
      const burn = sampleEnvelope(burnZ, 3);
      if (burn.length > 1) this.drawSlice(burn, burnZ, 0x8fd4a8, 0.22);
    }
  }

  private burnEnvelopeZ = Number.NaN;

  private drawSlice(
    samples: ReturnType<typeof sampleEnvelope>,
    z: number,
    color: number,
    opacity: number,
  ): void {
    const height = Math.max(0.4, z);
    const positions: number[] = [];
    const indices: number[] = [];
    samples.forEach((sample, index) => {
      const rad = (sample.azimuthDeg * Math.PI) / 180;
      const sx = Math.sin(rad);
      const sy = Math.cos(rad);
      positions.push(sample.inner * sx, height, sample.inner * sy);
      positions.push(sample.outer * sx, height, sample.outer * sy);
      if (index > 0) {
        const a = (index - 1) * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const sector = new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.envelopeGroup.add(sector);

    const outline: THREE.Vector3[] = [];
    for (const sample of samples) {
      const rad = (sample.azimuthDeg * Math.PI) / 180;
      outline.push(new THREE.Vector3(sample.outer * Math.sin(rad), height + 0.2, sample.outer * Math.cos(rad)));
    }
    for (let i = samples.length - 1; i >= 0; i--) {
      const sample = samples[i]!;
      const rad = (sample.azimuthDeg * Math.PI) / 180;
      outline.push(new THREE.Vector3(sample.inner * Math.sin(rad), height + 0.2, sample.inner * Math.cos(rad)));
    }
    if (outline[0]) outline.push(outline[0].clone());
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(outline),
      new THREE.LineBasicMaterial({ color }),
    );
    this.envelopeGroup.add(line);
  }

  setPose(pose: Pose, laserOn: boolean, power: number): void {
    const joints = inverseKinematics(pose);
    this.restYaw = joints.yaw;
    this.yaw.rotation.y = joints.yaw;
    this.shoulder.rotation.x = joints.shoulder - Math.PI / 2;
    this.elbow.rotation.x = joints.elbow;
    const material = this.beam.material as THREE.MeshBasicMaterial;
    material.opacity = laserOn ? 0.25 + power * 0.7 : 0;
    this.beam.visible = laserOn;
  }

  setPath(path: SimulatedPath): void {
    this.clearGroup(this.pathGroup);
    this.clearGroup(this.burnGroup);
    for (const segment of path.segments) {
      const geometry = new THREE.BufferGeometry().setFromPoints([
        this.toScene(segment.from),
        this.toScene(segment.to),
      ]);
      const color = segment.burn
        ? new THREE.Color().setHSL(0.05, 0.9, 0.42 + segment.power * 0.2)
        : new THREE.Color(0x8aa0b2);
      const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color }));
      (segment.burn ? this.burnGroup : this.pathGroup).add(line);
    }
  }

  setIdle(on: boolean): void {
    this.idle = on;
  }

  idleTick(now: number): void {
    if (!this.idle) {
      this.yaw.rotation.y = this.restYaw;
      return;
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      this.yaw.rotation.y = this.restYaw;
      return;
    }
    this.yaw.rotation.y = this.restYaw + Math.sin(now / 1800) * 0.07;
  }

  render(): void {
    this.idleTick(performance.now());
    this.camera.position.set(
      this.target.x + this.radius * Math.sin(this.phi) * Math.sin(this.theta),
      this.target.y + this.radius * Math.cos(this.phi),
      this.target.z + this.radius * Math.sin(this.phi) * Math.cos(this.theta),
    );
    this.camera.lookAt(this.target);
    this.renderer.render(this.scene, this.camera);
  }

  private toScene(pose: Pose): THREE.Vector3 {
    return new THREE.Vector3(pose.x, pose.z + 0.6, pose.y);
  }

  private clearGroup(group: THREE.Group): void {
    for (const child of [...group.children]) {
      group.remove(child);
      const mesh = child as THREE.Mesh;
      mesh.geometry?.dispose();
      const material = mesh.material;
      if (Array.isArray(material)) material.forEach((item) => item.dispose());
      else material?.dispose();
    }
  }

  private clampView(): void {
    this.radius = Math.min(MAX_RADIUS, Math.max(MIN_RADIUS, this.radius));
    this.phi = Math.min(MAX_PHI, Math.max(MIN_PHI, this.phi));
    this.target.x = Math.min(180, Math.max(-180, this.target.x));
    this.target.y = Math.min(80, Math.max(0, this.target.y));
    this.target.z = Math.min(280, Math.max(20, this.target.z));
  }

  private bindOrbit(): void {
    this.canvas.style.touchAction = "none";
    const stopScroll = (event: Event) => event.preventDefault();
    this.canvas.addEventListener("touchstart", stopScroll, { passive: false });
    this.canvas.addEventListener("touchmove", stopScroll, { passive: false });

    this.canvas.addEventListener("pointerdown", (event) => {
      this.canvas.setPointerCapture(event.pointerId);
      this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (this.pointers.size === 2) {
        const points = [...this.pointers.values()];
        this.pinchStart = Math.hypot(points[0]!.x - points[1]!.x, points[0]!.y - points[1]!.y);
        this.radiusStart = this.radius;
      }
    });

    this.canvas.addEventListener("pointermove", (event) => {
      const previous = this.pointers.get(event.pointerId);
      if (!previous) return;
      const dx = event.clientX - previous.x;
      const dy = event.clientY - previous.y;
      this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

      if (this.pointers.size === 1) {
        this.theta -= dx * 0.008;
        this.phi += dy * 0.008;
        this.clampView();
        return;
      }

      if (this.pointers.size >= 2) {
        const points = [...this.pointers.values()];
        const span = Math.hypot(points[0]!.x - points[1]!.x, points[0]!.y - points[1]!.y);
        if (this.pinchStart > 8) this.radius = this.radiusStart * (this.pinchStart / Math.max(8, span));
        this.target.x -= dx * 0.35;
        this.target.z += dy * 0.35;
        this.clampView();
      }
    });

    const release = (event: PointerEvent) => {
      this.pointers.delete(event.pointerId);
      if (this.pointers.size < 2) this.pinchStart = 0;
    };
    this.canvas.addEventListener("pointerup", release);
    this.canvas.addEventListener("pointercancel", release);

    this.canvas.addEventListener(
      "wheel",
      (event) => {
        event.preventDefault();
        this.radius += event.deltaY * 0.45;
        this.clampView();
      },
      { passive: false },
    );
  }
}
