import * as THREE from "three";
import { clearSimDirty, paintSimBurn, simDirty, type SimBurnState, type SimMaterial } from "../lib/sim-burn";
import { sceneQuality } from "../lib/scene-quality";

export class SimBurnView {
  readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly geometry: THREE.PlaneGeometry;
  private readonly texture: THREE.CanvasTexture;
  private readonly pixels: Uint8ClampedArray;
  private readonly paint: HTMLCanvasElement;
  private readonly laser: THREE.Mesh;
  private readonly beam: THREE.Mesh;
  private readonly glow: THREE.PointLight;
  private readonly sparks: THREE.Points;
  private readonly sparkMat: THREE.PointsMaterial;
  private readonly sparkPos: Float32Array;
  private readonly sparkLife: Float32Array;
  private state: SimBurnState | null = null;
  private material: SimMaterial;
  private theta = 0.12;
  private phi = 0.74;
  private radius = 3.4;
  private dragging = false;
  private lastX = 0;
  private lastY = 0;
  private frame = 0;
  private live = false;
  private autoOrbit = true;
  private readonly low: boolean;

  constructor(canvas: HTMLCanvasElement, material: SimMaterial) {
    this.canvas = canvas;
    this.material = material;
    this.low = sceneQuality() === "low";
    const cols = this.low ? 96 : 160;
    const rows = this.low ? 72 : 120;
    this.paint = document.createElement("canvas");
    this.paint.width = cols;
    this.paint.height = rows;
    this.pixels = new Uint8ClampedArray(cols * rows * 4);
    this.texture = new THREE.CanvasTexture(this.paint);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.geometry = new THREE.PlaneGeometry(2.4, 1.8, cols - 1, rows - 1);
    const mesh = new THREE.Mesh(
      this.geometry,
      new THREE.MeshStandardMaterial({ map: this.texture, roughness: 0.72, metalness: material.id === "metal" ? 0.45 : 0.04 }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.08;
    this.scene.add(mesh);
    const block = new THREE.Mesh(
      new THREE.BoxGeometry(2.48, 0.16, 1.88),
      new THREE.MeshStandardMaterial({ color: 0x6a4a2c, roughness: 0.86, metalness: 0.02 }),
    );
    block.position.y = -0.02;
    this.scene.add(block);
    this.scene.add(new THREE.HemisphereLight(0xfff4e4, 0x2a241c, 1.05));
    const key = new THREE.DirectionalLight(0xffffff, 0.85);
    key.position.set(2.2, 3.4, 1.6);
    this.scene.add(key);
    this.laser = new THREE.Mesh(
      new THREE.SphereGeometry(0.07, 14, 14),
      new THREE.MeshBasicMaterial({ color: 0xfff6d2 }),
    );
    this.laser.visible = false;
    this.scene.add(this.laser);
    this.beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.028, 0.72, 8),
      new THREE.MeshBasicMaterial({ color: 0xffc978, transparent: true, opacity: 0.72 }),
    );
    this.beam.visible = false;
    this.scene.add(this.beam);
    this.glow = new THREE.PointLight(0xffb15a, 0, 0.9);
    this.scene.add(this.glow);
    const count = this.low ? 22 : 48;
    this.sparkPos = new Float32Array(count * 3);
    this.sparkLife = new Float32Array(count);
    for (let i = 0; i < count; i++) this.sparkPos[i * 3 + 1] = -2;
    const sparkGeo = new THREE.BufferGeometry();
    sparkGeo.setAttribute("position", new THREE.BufferAttribute(this.sparkPos, 3));
    this.sparkMat = new THREE.PointsMaterial({ color: 0xffc27a, size: 0.045, transparent: true, opacity: 0.92 });
    this.sparks = new THREE.Points(sparkGeo, this.sparkMat);
    this.scene.add(this.sparks);
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 20);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !this.low, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.low ? 1.25 : 1.6));
    this.scene.background = new THREE.Color(0x14171c);
    canvas.addEventListener("pointerdown", (event) => this.onDown(event));
    canvas.addEventListener("pointermove", (event) => this.onMove(event));
    canvas.addEventListener("pointerup", () => { this.dragging = false; });
    canvas.addEventListener("pointercancel", () => { this.dragging = false; });
    this.resize();
  }

  get size(): { width: number; height: number } {
    return { width: this.paint.width, height: this.paint.height };
  }

  setMaterial(material: SimMaterial): void {
    this.material = material;
    const face = this.scene.children.find((child) => child instanceof THREE.Mesh && (child as THREE.Mesh).geometry === this.geometry) as THREE.Mesh | undefined;
    const mat = face?.material;
    if (mat && "metalness" in mat) (mat as THREE.MeshStandardMaterial).metalness = material.id === "metal" ? 0.45 : 0.04;
    const block = this.scene.children.find((child) => child instanceof THREE.Mesh && (child as THREE.Mesh).geometry.type === "BoxGeometry") as THREE.Mesh | undefined;
    if (block) {
      const color = material.id === "metal" ? 0x6d7c88 : material.id === "marble" ? 0xcfcbc3 : material.id === "slate" ? 0x3c4248 : material.id === "paper" ? 0xd9d2c4 : material.id === "leather" ? 0x6a3c24 : 0x6a4a2c;
      (block.material as THREE.MeshStandardMaterial).color.setHex(color);
    }
    this.sparkMat.color.setHex(material.smoke ? 0xc8c2b8 : 0xffd08a);
    this.sparkMat.size = material.smoke ? 0.06 : 0.04;
    if (this.state) this.refreshAll();
  }

  bind(state: SimBurnState): void {
    this.state = state;
    this.refreshAll();
  }

  showLaser(x: number, y: number, burning: boolean): void {
    if (!this.state) return;
    const px = (x / this.state.width - 0.5) * 2.4;
    const pz = (y / this.state.height - 0.5) * 1.8;
    const depth = this.state.depth[Math.max(0, Math.min(this.state.depth.length - 1, Math.round(y) * this.state.width + Math.round(x)))] ?? 0;
    const lift = 0.13 - Math.min(0.05, depth * 0.035);
    this.laser.position.set(px, lift, pz);
    this.beam.position.set(px, lift + 0.38, pz);
    this.glow.position.copy(this.laser.position);
    this.glow.intensity = burning ? 2.1 : 0.2;
    this.laser.visible = true;
    this.beam.visible = burning;
    if (burning) this.burst(px, pz);
  }

  hideLaser(): void {
    this.laser.visible = false;
    this.beam.visible = false;
    this.glow.intensity = 0;
  }

  refreshDirty(): void {
    if (!this.state || !simDirty(this.state)) return;
    const rect = {
      minX: this.state.dirtyMinX,
      minY: this.state.dirtyMinY,
      maxX: this.state.dirtyMaxX,
      maxY: this.state.dirtyMaxY,
    };
    paintSimBurn(this.state, this.material, this.pixels, rect);
    const ctx = this.paint.getContext("2d");
    if (!ctx) return;
    const image = ctx.createImageData(this.paint.width, this.paint.height);
    image.data.set(this.pixels);
    ctx.putImageData(image, 0, 0, rect.minX, rect.minY, rect.maxX - rect.minX + 1, rect.maxY - rect.minY + 1);
    this.texture.needsUpdate = true;
    const pos = this.geometry.attributes.position!;
    const cols = this.paint.width;
    for (let y = rect.minY; y <= rect.maxY; y++) {
      for (let x = rect.minX; x <= rect.maxX; x++) {
        const i = y * cols + x;
        const depth = this.state.depth[i] ?? 0;
        pos.setZ(i, -Math.min(0.05, depth * 0.035));
      }
    }
    pos.needsUpdate = true;
    this.geometry.computeVertexNormals();
    clearSimDirty(this.state);
  }

  start(): void {
    if (this.live) return;
    this.live = true;
    const tick = () => {
      if (!this.live) return;
      this.frame = requestAnimationFrame(tick);
      if (this.autoOrbit && !this.dragging) this.theta += 0.002;
      this.stepSparks();
      this.placeCamera();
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

  async capture(): Promise<Blob> {
    this.renderer.render(this.scene, this.camera);
    const blob = await new Promise<Blob | null>((resolve) => this.canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("Could not save the burn picture.");
    return blob;
  }

  dispose(): void {
    this.stop();
    this.renderer.dispose();
    this.geometry.dispose();
    this.texture.dispose();
  }

  private refreshAll(): void {
    if (!this.state) return;
    paintSimBurn(this.state, this.material, this.pixels);
    const ctx = this.paint.getContext("2d");
    if (!ctx) return;
    const image = ctx.createImageData(this.paint.width, this.paint.height);
    image.data.set(this.pixels);
    ctx.putImageData(image, 0, 0);
    this.texture.needsUpdate = true;
    const pos = this.geometry.attributes.position!;
    for (let i = 0; i < pos.count; i++) {
      const u = i % this.paint.width;
      const v = Math.floor(i / this.paint.width);
      const depth = this.state.depth[v * this.state.width + u] ?? 0;
      pos.setZ(i, -Math.min(0.05, depth * 0.035));
    }
    pos.needsUpdate = true;
    this.geometry.computeVertexNormals();
    clearSimDirty(this.state);
  }

  private burst(x: number, z: number): void {
    let spawned = 0;
    const want = this.material.smoke ? 2 : 3;
    for (let i = 0; i < this.sparkLife.length && spawned < want; i++) {
      if (this.sparkLife[i]! > 0) continue;
      this.sparkLife[i] = 0.28 + Math.random() * 0.3;
      this.sparkPos[i * 3] = x + (Math.random() - 0.5) * 0.05;
      this.sparkPos[i * 3 + 1] = 0.15;
      this.sparkPos[i * 3 + 2] = z + (Math.random() - 0.5) * 0.05;
      spawned += 1;
    }
    this.sparks.geometry.attributes.position!.needsUpdate = true;
  }

  private stepSparks(): void {
    let dirty = false;
    for (let i = 0; i < this.sparkLife.length; i++) {
      if (this.sparkLife[i]! <= 0) continue;
      this.sparkLife[i]! -= 0.03;
      this.sparkPos[i * 3 + 1]! += this.material.smoke ? 0.012 : 0.02;
      this.sparkPos[i * 3]! += (Math.random() - 0.5) * 0.01;
      dirty = true;
      if (this.sparkLife[i]! <= 0) this.sparkPos[i * 3 + 1] = -2;
    }
    if (dirty) this.sparks.geometry.attributes.position!.needsUpdate = true;
  }

  private placeCamera(): void {
    const y = Math.sin(this.phi) * this.radius;
    const flat = Math.cos(this.phi) * this.radius;
    this.camera.position.set(Math.sin(this.theta) * flat, y, Math.cos(this.theta) * flat);
    this.camera.lookAt(0, 0, 0);
  }

  private onDown(event: PointerEvent): void {
    this.dragging = true;
    this.autoOrbit = false;
    this.lastX = event.clientX;
    this.lastY = event.clientY;
    this.canvas.setPointerCapture(event.pointerId);
  }

  private onMove(event: PointerEvent): void {
    if (!this.dragging) return;
    this.theta -= (event.clientX - this.lastX) * 0.008;
    this.phi = Math.max(0.35, Math.min(1.25, this.phi + (event.clientY - this.lastY) * 0.006));
    this.lastX = event.clientX;
    this.lastY = event.clientY;
  }
}
