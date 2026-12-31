import * as THREE from "three";
import type { StlTriangle } from "../lib/make3d";
import { sceneQuality } from "../lib/scene-quality";

export class Make3dView {
  readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private mesh: THREE.Mesh | null = null;
  private theta = 0.08;
  private phi = 0.68;
  private radius = 140;
  private dragging = false;
  private lastX = 0;
  private lastY = 0;
  private frame = 0;
  private live = false;
  private center = new THREE.Vector3();

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const low = sceneQuality() === "low";
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 800);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !low, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, low ? 1.25 : 1.6));
    this.scene.background = new THREE.Color(0x14171c);
    this.scene.add(new THREE.HemisphereLight(0xfff6ea, 0x243040, 1.1));
    const key = new THREE.DirectionalLight(0xffffff, 1.15);
    key.position.set(50, 36, 28);
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0xffe2c4, 0.35);
    fill.position.set(-30, 20, -40);
    this.scene.add(fill);
    canvas.addEventListener("pointerdown", (event) => {
      this.dragging = true;
      this.lastX = event.clientX;
      this.lastY = event.clientY;
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener("pointermove", (event) => {
      if (!this.dragging) return;
      this.theta -= (event.clientX - this.lastX) * 0.008;
      this.phi = Math.max(0.28, Math.min(1.12, this.phi + (event.clientY - this.lastY) * 0.006));
      this.lastX = event.clientX;
      this.lastY = event.clientY;
    });
    canvas.addEventListener("pointerup", () => { this.dragging = false; });
    this.resize();
  }

  show(triangles: readonly StlTriangle[]): void {
    if (this.mesh) {
      this.scene.remove(this.mesh);
      this.mesh.geometry.dispose();
      (this.mesh.material as THREE.Material).dispose();
    }
    const positions = new Float32Array(triangles.length * 9);
    let minX = Infinity;
    let minY = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let maxZ = -Infinity;
    triangles.forEach((tri, index) => {
      const pts = [tri.a, tri.b, tri.c];
      pts.forEach((point, p) => {
        const o = index * 9 + p * 3;
        positions[o] = point[0];
        positions[o + 1] = point[2] * 2.4;
        positions[o + 2] = point[1];
        minX = Math.min(minX, point[0]);
        maxX = Math.max(maxX, point[0]);
        minY = Math.min(minY, point[1]);
        maxY = Math.max(maxY, point[1]);
        minZ = Math.min(minZ, point[2] * 2.4);
        maxZ = Math.max(maxZ, point[2] * 2.4);
      });
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.computeVertexNormals();
    const colors = new Float32Array(positions.length);
    const span = Math.max(0.001, maxZ - minZ);
    for (let i = 0; i < positions.length; i += 3) {
      const t = (positions[i + 1]! - minZ) / span;
      colors[i] = 0.55 + t * 0.38;
      colors[i + 1] = 0.42 + t * 0.36;
      colors[i + 2] = 0.28 + t * 0.28;
    }
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    this.mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.04, side: THREE.DoubleSide }));
    this.scene.add(this.mesh);
    this.center.set((minX + maxX) / 2, (minZ + maxZ) / 2, (minY + maxY) / 2);
    this.radius = Math.max(40, Math.hypot(maxX - minX, maxY - minY, maxZ - minZ) * 1.35);
    this.mesh.position.set(-this.center.x, -this.center.y, -this.center.z);
  }

  start(): void {
    if (this.live) return;
    this.live = true;
    const tick = () => {
      if (!this.live) return;
      this.frame = requestAnimationFrame(tick);
      if (!this.dragging) this.theta += 0.0022;
      const y = Math.sin(this.phi) * this.radius;
      const flat = Math.cos(this.phi) * this.radius;
      this.camera.position.set(Math.sin(this.theta) * flat, y, Math.cos(this.theta) * flat);
      this.camera.lookAt(0, 0, 0);
      this.renderer.render(this.scene, this.camera);
    };
    tick();
  }

  stop(): void {
    this.live = false;
    cancelAnimationFrame(this.frame);
  }

  resize(): void {
    const width = Math.max(1, this.canvas.clientWidth || 320);
    const height = Math.max(1, this.canvas.clientHeight || 240);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }
}
