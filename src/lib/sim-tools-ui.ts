import { flattenCanvas, worldLines, type CanvasDoc } from "./canvas-doc";
import { fillMask, maskFromImage, maskFromLines, sampleMask, type DesignMask } from "./design-mask";
import { shareCanceled, shareOrSaveFile } from "./file-share";
import type { Polyline } from "./image-gcode";
import type { PowerScale } from "./laser";
import {
  buildHeightField,
  heightFieldTriangles,
  make3dStl,
  type Make3dMode,
  type Make3dOptions,
} from "./make3d";
import {
  SIM_MATERIALS,
  createSimBurn,
  materialById,
  simProgress,
  stepSimBurn,
  strokesFromLines,
  strokesFromPath,
  type SimBurnState,
  type SimMaterialId,
} from "./sim-burn";
import { simulatePath } from "./toolpath";
import { Make3dView } from "../sim/make3d-view";
import { SimBurnView } from "../sim/sim-burn-view";

export interface SimDesignSource {
  commands: readonly { command: string }[];
  layoutDoc: CanvasDoc;
  designImage: { data: Uint8ClampedArray; width: number; height: number } | null;
  designLines: { lines: Polyline[]; width: number; height: number } | null;
  gcodePreview: { lines: Polyline[]; width: number; height: number } | null;
  power: number;
  speed: number;
  scale: PowerScale;
  start: { x: number; y: number; z: number };
}

export interface SimToolsHost {
  design: () => SimDesignSource;
  burnForReal: () => void;
}

let host: SimToolsHost | null = null;
let burnView: SimBurnView | null = null;
let printView: Make3dView | null = null;
let burnState: SimBurnState | null = null;
let playing = false;
let playFrame = 0;
let lastTick = 0;
let playedMs = 0;
let materialId: SimMaterialId = "wood";
let followJob = true;
let soundOn = false;
let audio: AudioContext | null = null;
let hum: { osc: OscillatorNode; gain: GainNode } | null = null;
let makeMode: Make3dMode = "raised";
let stamp = false;

export function mountSimTools(next: SimToolsHost): void {
  host = next;
  const materials = document.getElementById("sim-burn-materials");
  if (materials && !materials.childElementCount) {
    materials.innerHTML = SIM_MATERIALS.map((item) => `<button type="button" data-sim-material="${item.id}">${item.name}</button>`).join("");
  }
  document.getElementById("sim-burn-materials")?.addEventListener("click", (event) => {
    const button = (event.target as HTMLElement).closest<HTMLElement>("[data-sim-material]");
    if (!button?.dataset.simMaterial) return;
    materialId = button.dataset.simMaterial as SimMaterialId;
    syncMaterialButtons();
    burnView?.setMaterial(materialById(materialId));
    rebuildBurn(false);
  });
  document.getElementById("sim-burn-play")?.addEventListener("click", () => setPlaying(true));
  document.getElementById("sim-burn-pause")?.addEventListener("click", () => setPlaying(false));
  document.getElementById("sim-burn-redo")?.addEventListener("click", () => rebuildBurn(true));
  document.getElementById("sim-burn-again")?.addEventListener("click", () => rebuildBurn(true));
  document.getElementById("sim-burn-share")?.addEventListener("click", () => { void shareBurn(); });
  document.getElementById("sim-burn-real")?.addEventListener("click", () => host?.burnForReal());
  document.getElementById("sim-burn-speed")?.addEventListener("input", updateBurnLabels);
  document.getElementById("sim-burn-power")?.addEventListener("input", () => { followJob = false; syncFollow(); rebuildBurn(false); });
  document.getElementById("sim-burn-feed")?.addEventListener("input", () => { followJob = false; syncFollow(); rebuildBurn(false); });
  document.getElementById("sim-burn-follow")?.addEventListener("change", () => {
    followJob = (document.getElementById("sim-burn-follow") as HTMLInputElement).checked;
    rebuildBurn(false);
  });
  document.getElementById("sim-burn-sound")?.addEventListener("change", () => {
    soundOn = (document.getElementById("sim-burn-sound") as HTMLInputElement).checked;
    if (!soundOn) stopHum();
    else if (playing) startHum();
  });
  document.getElementById("make3d-modes")?.addEventListener("click", (event) => {
    const button = (event.target as HTMLElement).closest<HTMLElement>("[data-make-mode]");
    if (!button?.dataset.makeMode) return;
    makeMode = button.dataset.makeMode as Make3dMode;
    stamp = button.dataset.makeMode === "stamp";
    if (stamp) makeMode = "cutter";
    syncMakeModes();
    refreshMake3d();
  });
  for (const id of ["make3d-size", "make3d-base", "make3d-relief", "make3d-border"]) {
    document.getElementById(id)?.addEventListener("input", () => refreshMake3d());
  }
  document.getElementById("make3d-export")?.addEventListener("click", () => { void exportMake3d(); });
  window.addEventListener("resize", () => {
    burnView?.resize();
    printView?.resize();
  });
  syncMaterialButtons();
  syncMakeModes();
  updateBurnLabels();
}

export function syncSimTools(page: string): void {
  if (page === "sim-burn") openSimBurn(false);
  else {
    setPlaying(false);
    burnView?.stop();
  }
  if (page === "make3d") openMake3d();
  else printView?.stop();
}

export function prefillSimBurn(material: SimMaterialId, power: number, speed: number, followPath = false): void {
  materialId = material;
  followJob = followPath;
  const follow = document.getElementById("sim-burn-follow") as HTMLInputElement | null;
  if (follow) follow.checked = followPath;
  setRange("sim-burn-power", power);
  setRange("sim-burn-feed", speed);
  syncMaterialButtons();
  burnView?.setMaterial(materialById(materialId));
}

export function openSimBurn(autoplay: boolean): void {
  const canvas = document.getElementById("sim-burn-stage") as HTMLCanvasElement | null;
  if (!canvas) return;
  if (!burnView) burnView = new SimBurnView(canvas, materialById(materialId));
  burnView.resize();
  burnView.start();
  const source = host?.design();
  if (source) {
    setRange("sim-burn-power", source.power);
    setRange("sim-burn-feed", source.speed);
  }
  rebuildBurn(autoplay);
}

function openMake3d(): void {
  const canvas = document.getElementById("make3d-stage") as HTMLCanvasElement | null;
  if (!canvas) return;
  if (!printView) printView = new Make3dView(canvas);
  printView.resize();
  printView.start();
  refreshMake3d();
}

function rebuildBurn(autoplay: boolean): void {
  if (!burnView || !host) return;
  setPlaying(false);
  hideFinish();
  const source = host.design();
  const size = burnView.size;
  const built = buildBurn(source, size.width, size.height);
  burnState = built.state;
  burnView.bind(burnState);
  burnView.hideLaser();
  setText("sim-burn-source", built.note);
  updateProgress();
  updateBurnLabels();
  if (autoplay) setPlaying(true);
}

function buildBurn(source: SimDesignSource, width: number, height: number): { state: SimBurnState; note: string } {
  const power = rangeValue("sim-burn-power", source.power);
  const speed = rangeValue("sim-burn-feed", source.speed);
  const mask = designMask(source, width, height);
  if (followJob && source.commands.length) {
    const path = simulatePath(source.commands, source.start, source.scale);
    const strokes = strokesFromPath(path.segments.map((segment) => ({
      x0: segment.from.x,
      y0: segment.from.y,
      x1: segment.to.x,
      y1: segment.to.y,
      burn: segment.burn,
      power: segment.power,
      speed: segment.to.feed,
    })), width, height);
    if (strokes.some((stroke) => stroke.burn)) {
      return { state: createSimBurn(mask, power, speed, strokes), note: "Following the prepared toolpath, including each object's power and speed." };
    }
  }
  if (followJob && source.layoutDoc.objects.length) {
    const lines = source.layoutDoc.objects.flatMap((object) =>
      worldLines(object).map((line) => ({ points: line.points, power: object.powerPercent, speed: object.speedMmMin })),
    );
    const strokes = strokesFromLines(lines, width, height);
    if (strokes.length) {
      return { state: createSimBurn(mask, power, speed, strokes), note: "Each object burns at its own power and speed. Move a slider to try one setting for the whole design." };
    }
  }
  if (source.designLines?.lines.length || source.gcodePreview?.lines.length) {
    const drawing = source.designLines ?? source.gcodePreview!;
    const strokes = strokesFromLines(drawing.lines.map((line) => ({ points: line.points, power: line.power ?? power, speed })), width, height);
    return { state: createSimBurn(mask, power, speed, strokes), note: "Using this drawing. Higher power and slower speed burn darker and deeper." };
  }
  const note = source.designImage
    ? "Using this photo. Higher power and slower speed burn darker and deeper."
    : "Sample design. Choose text, a photo, a shape, a snowflake, or G-code to burn your own.";
  return { state: createSimBurn(mask, power, speed), note };
}

function designMask(source: SimDesignSource, width: number, height: number): DesignMask {
  if (source.designImage) return maskFromImage(source.designImage.data, source.designImage.width, source.designImage.height, width, height);
  if (source.layoutDoc.objects.length) {
    const flat = flattenCanvas(source.layoutDoc);
    return maskFromLines(flat.lines, flat.width, flat.height, width, height);
  }
  if (source.designLines) return maskFromLines(source.designLines.lines, source.designLines.width, source.designLines.height, width, height);
  if (source.gcodePreview) return maskFromLines(source.gcodePreview.lines, source.gcodePreview.width, source.gcodePreview.height, width, height);
  return sampleMask(width, height);
}

function setPlaying(next: boolean): void {
  playing = next;
  if (!playing) {
    cancelAnimationFrame(playFrame);
    stopHum();
    burnView?.hideLaser();
    return;
  }
  hideFinish();
  lastTick = performance.now();
  playedMs = burnState ? simProgress(burnState) * 9000 : 0;
  if (soundOn) startHum();
  const tick = (now: number) => {
    if (!playing || !burnState || !burnView) return;
    const speed = rangeValue("sim-burn-speed", 2);
    const elapsed = Math.max(0, now - lastTick);
    lastTick = now;
    playedMs += elapsed * speed;
    const total = Math.max(1, burnState.strokes.length);
    const want = Math.min(total, Math.floor((playedMs / 9000) * total));
    const steps = Math.max(0, want - burnState.stroke);
    const head = steps ? stepSimBurn(burnState, materialById(materialId), steps) : null;
    burnView.refreshDirty();
    if (head) burnView.showLaser(head.x, head.y, head.burning);
    updateProgress();
    if (simProgress(burnState) >= 1) {
      setPlaying(false);
      burnView.hideLaser();
      showFinish();
      return;
    }
    playFrame = requestAnimationFrame(tick);
  };
  playFrame = requestAnimationFrame(tick);
}

function updateProgress(): void {
  const value = burnState ? simProgress(burnState) : 0;
  const bar = document.getElementById("sim-burn-progress") as HTMLProgressElement | null;
  if (bar) bar.value = value;
  setText("sim-burn-progress-label", `${Math.round(value * 100)}%`);
}

function showFinish(): void {
  const card = document.getElementById("sim-burn-finish");
  card?.classList.remove("hidden");
  card?.scrollIntoView({ block: "center", behavior: "smooth" });
}

function hideFinish(): void {
  document.getElementById("sim-burn-finish")?.classList.add("hidden");
}

async function shareBurn(): Promise<void> {
  if (!burnView) return;
  try {
    const blob = await burnView.capture();
    await shareOrSaveFile(blob, "robotdriver-sim-burn.png", "image/png", "Sim Burn");
  } catch (error) {
    if (!shareCanceled(error)) setText("sim-burn-source", "Could not share the picture.");
  }
}

function refreshMake3d(): void {
  if (!host || !printView) return;
  const source = host.design();
  const options = makeOptions();
  const raw = designMask(source, 140, 108);
  const mask = lithophaneOrCutter(options) ? raw : fillMask(raw);
  const field = buildHeightField(mask, options);
  const tris = heightFieldTriangles(field);
  printView.show(tris);
  setText("make3d-status", `${options.sizeMm.toFixed(0)} mm wide · ${tris.length} triangles · ready to print`);
  updateMakeLabels();
}

async function exportMake3d(): Promise<void> {
  if (!host) return;
  const source = host.design();
  const options = makeOptions();
  const raw = designMask(source, 140, 108);
  const mask = lithophaneOrCutter(options) ? raw : fillMask(raw);
  const buffer = make3dStl(mask, options);
  try {
    await shareOrSaveFile(new Blob([buffer], { type: "model/stl" }), "robotdriver-make3d.stl", "model/stl", "Make 3D");
    setText("make3d-status", "STL ready. Share it or save it for the printer.");
  } catch (error) {
    if (!shareCanceled(error)) setText("make3d-status", "Could not share the STL.");
  }
}

function lithophaneOrCutter(options: Make3dOptions): boolean {
  return options.mode === "lithophane" || (options.mode === "cutter" && !options.stamp);
}

function makeOptions(): Make3dOptions {
  return {
    mode: makeMode,
    sizeMm: rangeValue("make3d-size", 60),
    baseMm: rangeValue("make3d-base", 2),
    reliefMm: rangeValue("make3d-relief", 1.4),
    borderMm: rangeValue("make3d-border", 3),
    stamp,
  };
}

function syncMaterialButtons(): void {
  for (const button of document.querySelectorAll<HTMLButtonElement>("[data-sim-material]")) {
    button.classList.toggle("active", button.dataset.simMaterial === materialId);
  }
}

function syncMakeModes(): void {
  for (const button of document.querySelectorAll<HTMLButtonElement>("[data-make-mode]")) {
    const id = button.dataset.makeMode;
    button.classList.toggle("active", stamp ? id === "stamp" : id === makeMode);
  }
}

function syncFollow(): void {
  const box = document.getElementById("sim-burn-follow") as HTMLInputElement | null;
  if (box) box.checked = followJob;
}

function updateBurnLabels(): void {
  setText("sim-burn-power-out", `${Math.round(rangeValue("sim-burn-power", 70))}%`);
  setText("sim-burn-feed-out", `${Math.round(rangeValue("sim-burn-feed", 1800))} mm/min`);
  setText("sim-burn-speed-out", `${rangeValue("sim-burn-speed", 2).toFixed(1)}×`);
}

function updateMakeLabels(): void {
  setText("make3d-size-out", `${Math.round(rangeValue("make3d-size", 60))} mm`);
  setText("make3d-base-out", `${rangeValue("make3d-base", 2).toFixed(1)} mm`);
  setText("make3d-relief-out", `${rangeValue("make3d-relief", 1.4).toFixed(1)} mm`);
  setText("make3d-border-out", `${rangeValue("make3d-border", 3).toFixed(1)} mm`);
}

function startHum(): void {
  try {
    audio ??= new AudioContext();
    void audio.resume();
    stopHum();
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = "sine";
    osc.frequency.value = 186;
    gain.gain.value = 0.018;
    osc.connect(gain);
    gain.connect(audio.destination);
    osc.start();
    hum = { osc, gain };
  } catch {
    hum = null;
  }
}

function stopHum(): void {
  try { hum?.osc.stop(); } catch { /* Already stopped. */ }
  hum = null;
}

function rangeValue(id: string, fallback: number): number {
  const input = document.getElementById(id) as HTMLInputElement | null;
  const value = Number(input?.value);
  return Number.isFinite(value) ? value : fallback;
}

function setRange(id: string, value: number): void {
  const input = document.getElementById(id) as HTMLInputElement | null;
  if (input && Number.isFinite(value)) input.value = String(value);
}

function setText(id: string, text: string): void {
  const node = document.getElementById(id);
  if (node) node.textContent = text;
}
