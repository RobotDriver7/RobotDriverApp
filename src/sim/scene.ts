import * as THREE from "three";
import { sampleEnvelope } from "../lib/envelope";
import { ARM_MODEL, inverseKinematics } from "../lib/kinematics";
import type { Pose } from "../lib/protocol";
import type { SimulatedPath } from "../lib/toolpath";

export type SceneView = "top" | "front" | "iso";

const MIN_RADIUS = 280;
const MAX_RADIUS = 920;
const MIN_PHI = 0.12;
const MAX_PHI = 1.42;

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
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private theta = 0;
  private phi = 0.18;
  private radius = 640;
  private target = new THREE.Vector3(0, 8, 150);
  private pinchStart = 0;
  private radiusStart = 640;
  private envelopeZ = Number.NaN;
  private dark = true;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.camera = new THREE.PerspectiveCamera(42, 1, 1, 4000);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x6d675f, 1.15));
    const key = new THREE.DirectionalLight(0xffffff, 0.85);
    key.position.set(180, 260, 140);
    this.scene.add(key);
    this.applyTheme(true);

    const table = new THREE.Mesh(
      new THREE.CircleGeometry(460, 64),
      new THREE.MeshStandardMaterial({ color: 0x2a3038, roughness: 0.92 }),
    );
    table.rotation.x = -Math.PI / 2;
    table.position.y = -0.4;
    this.scene.add(table);

    const white = new THREE.MeshStandardMaterial({ color: 0xf4f2ee, roughness: 0.45 });
    const joint = new THREE.MeshStandardMaterial({ color: 0xd9d4cc, roughness: 0.4 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.5 });

    const base = new THREE.Mesh(new THREE.CylinderGeometry(78, 86, 36, 40), white);
    base.position.y = 18;
    this.scene.add(base);
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(52, 58, 28, 32), white);
    collar.position.y = 48;
    this.scene.add(collar);

    this.yaw.position.y = 62;
    this.scene.add(this.yaw);
    const shoulderHousing = new THREE.Mesh(new THREE.SphereGeometry(28, 24, 16), joint);
    this.yaw.add(shoulderHousing);

    this.shoulder.position.set(0, ARM_MODEL.shoulderHeight - 62, ARM_MODEL.shoulderRadial);
    this.yaw.add(this.shoulder);
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(16, ARM_MODEL.upper - 20, 6, 12), white);
    upper.position.y = ARM_MODEL.upper / 2;
    this.shoulder.add(upper);

    this.elbow.position.y = ARM_MODEL.upper;
    this.shoulder.add(this.elbow);
    const elbowJoint = new THREE.Mesh(new THREE.SphereGeometry(18, 20, 14), joint);
    this.elbow.add(elbowJoint);
    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(14, ARM_MODEL.forearm - 18, 6, 12), white);
    forearm.position.y = ARM_MODEL.forearm / 2;
    this.elbow.add(forearm);

    const wrist = new THREE.Group();
    wrist.position.y = ARM_MODEL.forearm;
    this.elbow.add(wrist);
    const head = new THREE.Mesh(new THREE.BoxGeometry(28, 22, 34), white);
    head.position.y = -8;
    wrist.add(head);
    const laser = new THREE.Mesh(new THREE.CylinderGeometry(9, 11, 28, 20), dark);
    laser.position.y = -28;
    wrist.add(laser);

    this.beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.6, 1.4, ARM_MODEL.toolDrop, 8),
      new THREE.MeshBasicMaterial({ color: 0xff6a2a, transparent: true, opacity: 0 }),
    );
    this.beam.position.y = -ARM_MODEL.toolDrop / 2 - 28;
    wrist.add(this.beam);

    this.scene.add(this.envelopeGroup);
    this.scene.add(this.pathGroup);
    this.scene.add(this.burnGroup);
    this.setEnvelopeZ(0);
    this.bindOrbit();
    this.resize();
    this.setView("top");
    this.setPose({ x: 0, y: 180, z: 0 }, false, 0);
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
        opacity: 0.28,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    shade.rotation.x = -Math.PI / 2;
    shade.position.y = 0.15;
    this.envelopeGroup.add(shade);
    this.drawSlice(samples, z, 0xff7a33, 0.42);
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

  render(): void {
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
