import * as THREE from "three";
import { ARM_MODEL, inverseKinematics } from "../lib/kinematics";
import type { Pose } from "../lib/protocol";
import type { SimulatedPath } from "../lib/toolpath";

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
  private dragging = false;
  private lastX = 0;
  private lastY = 0;
  private theta = 0.7;
  private phi = 1.05;
  private radius = 620;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.scene.background = new THREE.Color(0xe7e1d6);
    this.camera = new THREE.PerspectiveCamera(42, 1, 1, 4000);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xb7b1a6, 1.1));
    const key = new THREE.DirectionalLight(0xffffff, 0.8);
    key.position.set(180, 260, 140);
    this.scene.add(key);

    const table = new THREE.Mesh(
      new THREE.CircleGeometry(280, 48),
      new THREE.MeshStandardMaterial({ color: 0xf7f4ee, roughness: 0.9 }),
    );
    table.rotation.x = -Math.PI / 2;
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
      new THREE.MeshBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0 }),
    );
    this.beam.position.y = -ARM_MODEL.toolDrop / 2 - 28;
    wrist.add(this.beam);

    this.scene.add(this.pathGroup);
    this.scene.add(this.burnGroup);
    this.bindOrbit();
    this.resize();
    this.setPose({ x: 0, y: 180, z: 0 }, false, 0);
  }

  resize(): void {
    const width = this.canvas.clientWidth || 320;
    const height = this.canvas.clientHeight || 280;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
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
        ? new THREE.Color().setHSL(0.05, 0.85, 0.28 + segment.power * 0.25)
        : new THREE.Color(0x8aa0b2);
      const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color }));
      (segment.burn ? this.burnGroup : this.pathGroup).add(line);
    }
  }

  render(): void {
    this.camera.position.set(
      this.radius * Math.sin(this.phi) * Math.sin(this.theta),
      this.radius * Math.cos(this.phi),
      this.radius * Math.sin(this.phi) * Math.cos(this.theta),
    );
    this.camera.lookAt(0, 40, 120);
    this.renderer.render(this.scene, this.camera);
  }

  private toScene(pose: Pose): THREE.Vector3 {
    // Robot Y is forward, Z is up. Three.js Y is up.
    return new THREE.Vector3(pose.x, pose.z + 0.4, pose.y);
  }

  private clearGroup(group: THREE.Group): void {
    for (const child of [...group.children]) {
      group.remove(child);
      const mesh = child as THREE.Line;
      mesh.geometry?.dispose();
      const material = mesh.material;
      if (Array.isArray(material)) material.forEach((item) => item.dispose());
      else material?.dispose();
    }
  }

  private bindOrbit(): void {
    this.canvas.addEventListener("pointerdown", (event) => {
      this.dragging = true;
      this.lastX = event.clientX;
      this.lastY = event.clientY;
      this.canvas.setPointerCapture(event.pointerId);
    });
    this.canvas.addEventListener("pointermove", (event) => {
      if (!this.dragging) return;
      this.theta -= (event.clientX - this.lastX) * 0.008;
      this.phi = Math.min(1.45, Math.max(0.25, this.phi + (event.clientY - this.lastY) * 0.008));
      this.lastX = event.clientX;
      this.lastY = event.clientY;
    });
    this.canvas.addEventListener("pointerup", () => {
      this.dragging = false;
    });
    this.canvas.addEventListener(
      "wheel",
      (event) => {
        event.preventDefault();
        this.radius = Math.min(1200, Math.max(280, this.radius + event.deltaY * 0.4));
      },
      { passive: false },
    );
  }
}
