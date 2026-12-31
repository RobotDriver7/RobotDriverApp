import type { DesignMask } from "./design-mask";

export type SimMaterialId = "wood" | "marble" | "slate" | "leather" | "metal" | "cardboard" | "paper";

export interface SimMaterial {
  id: SimMaterialId;
  name: string;
  bite: number;
  smoke: boolean;
  base: [number, number, number];
  burn: [number, number, number];
}

export const SIM_MATERIALS: SimMaterial[] = [
  { id: "wood", name: "Wood", bite: 1, smoke: true, base: [196, 150, 98], burn: [62, 34, 18] },
  { id: "marble", name: "Marble", bite: 0.42, smoke: false, base: [226, 224, 218], burn: [92, 90, 86] },
  { id: "slate", name: "Slate", bite: 0.5, smoke: false, base: [72, 78, 84], burn: [28, 30, 34] },
  { id: "leather", name: "Leather", bite: 0.85, smoke: true, base: [138, 78, 48], burn: [48, 24, 16] },
  { id: "metal", name: "Anodized metal", bite: 0.7, smoke: false, base: [92, 108, 122], burn: [214, 220, 226] },
  { id: "cardboard", name: "Cardboard", bite: 1.15, smoke: true, base: [186, 154, 104], burn: [78, 48, 24] },
  { id: "paper", name: "Paper", bite: 1.25, smoke: true, base: [244, 240, 230], burn: [92, 62, 36] },
];

export interface BurnStroke {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  power: number;
  speed: number;
  burn: boolean;
}

export interface SimBurnState {
  width: number;
  height: number;
  depth: Float32Array;
  dark: Float32Array;
  stroke: number;
  strokes: BurnStroke[];
  dirtyMinX: number;
  dirtyMinY: number;
  dirtyMaxX: number;
  dirtyMaxY: number;
}

export function materialById(id: string): SimMaterial {
  return SIM_MATERIALS.find((item) => item.id === id) ?? SIM_MATERIALS[0]!;
}

/** Energy rises with power and falls with speed, so the mark teaches both settings. */
export function burnEnergy(powerPercent: number, speedMmMin: number, material: SimMaterial): number {
  const power = Math.max(1, Math.min(100, powerPercent)) / 100;
  const speed = Math.max(200, speedMmMin);
  return power * (1800 / speed) * material.bite;
}

export function strokesFromMask(mask: DesignMask, power: number, speed: number): BurnStroke[] {
  const strokes: BurnStroke[] = [];
  for (let y = 2; y < mask.height - 2; y += 1) {
    let start = -1;
    for (let x = 2; x < mask.width - 2; x++) {
      const on = mask.values[y * mask.width + x]! > 0.28;
      if (on && start < 0) start = x;
      if ((!on || x === mask.width - 3) && start >= 0) {
        const end = on ? x : x - 1;
        strokes.push({ x0: start, y0: y, x1: end, y1: y, power, speed, burn: true });
        start = -1;
      }
    }
  }
  return strokes;
}

export function createSimBurn(mask: DesignMask, power: number, speed: number, strokes?: BurnStroke[]): SimBurnState {
  return {
    width: mask.width,
    height: mask.height,
    depth: new Float32Array(mask.width * mask.height),
    dark: new Float32Array(mask.width * mask.height),
    stroke: 0,
    strokes: strokes?.length ? strokes : strokesFromMask(mask, power, speed),
    dirtyMinX: 0,
    dirtyMinY: 0,
    dirtyMaxX: -1,
    dirtyMaxY: -1,
  };
}

export function clearSimDirty(state: SimBurnState): void {
  state.dirtyMaxX = -1;
  state.dirtyMaxY = -1;
}

export function simDirty(state: SimBurnState): boolean {
  return state.dirtyMaxX >= state.dirtyMinX && state.dirtyMaxY >= state.dirtyMinY;
}

export interface PathStrokeInput {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  burn: boolean;
  power: number;
  speed: number;
}

/** Map a real toolpath onto the heightmap. Power is 0..1, speed is mm/min. */
export function strokesFromPath(segments: readonly PathStrokeInput[], width: number, height: number): BurnStroke[] {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const segment of segments) {
    if (!segment.burn) continue;
    minX = Math.min(minX, segment.x0, segment.x1);
    minY = Math.min(minY, segment.y0, segment.y1);
    maxX = Math.max(maxX, segment.x0, segment.x1);
    maxY = Math.max(maxY, segment.y0, segment.y1);
  }
  if (!Number.isFinite(minX)) return [];
  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const margin = 8;
  const scale = Math.min((width - margin * 2) / spanX, (height - margin * 2) / spanY);
  const ox = (width - spanX * scale) / 2;
  const oy = (height - spanY * scale) / 2;
  const mapX = (x: number) => ox + (x - minX) * scale;
  const mapY = (y: number) => height - (oy + (y - minY) * scale);
  return segments.map((segment) => ({
    x0: mapX(segment.x0),
    y0: mapY(segment.y0),
    x1: mapX(segment.x1),
    y1: mapY(segment.y1),
    power: Math.max(1, Math.min(100, segment.power * 100)),
    speed: Math.max(60, segment.speed),
    burn: segment.burn,
  }));
}

export function strokesFromLines(
  lines: readonly { points: { x: number; y: number }[]; power: number; speed: number }[],
  width: number,
  height: number,
): BurnStroke[] {
  const segments: PathStrokeInput[] = [];
  for (const line of lines) {
    for (let i = 1; i < line.points.length; i++) {
      const a = line.points[i - 1]!;
      const b = line.points[i]!;
      segments.push({ x0: a.x, y0: a.y, x1: b.x, y1: b.y, burn: true, power: line.power / 100, speed: line.speed });
    }
  }
  return strokesFromPath(segments, width, height);
}

export function simProgress(state: SimBurnState): number {
  if (!state.strokes.length) return 1;
  return Math.min(1, state.stroke / state.strokes.length);
}

export function stepSimBurn(state: SimBurnState, material: SimMaterial, count = 1): { x: number; y: number; burning: boolean } | null {
  let last: { x: number; y: number; burning: boolean } | null = null;
  for (let n = 0; n < count && state.stroke < state.strokes.length; n++) {
    const stroke = state.strokes[state.stroke]!;
    state.stroke += 1;
    last = { x: stroke.x1, y: stroke.y1, burning: stroke.burn };
    if (!stroke.burn) continue;
    const energy = burnEnergy(stroke.power, stroke.speed, material);
    stamp(state, stroke, energy);
  }
  return last;
}

function stamp(state: SimBurnState, stroke: BurnStroke, energy: number): void {
  const steps = Math.max(1, Math.ceil(Math.hypot(stroke.x1 - stroke.x0, stroke.y1 - stroke.y0)));
  const radius = 1.7;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const cx = stroke.x0 + (stroke.x1 - stroke.x0) * t;
    const cy = stroke.y0 + (stroke.y1 - stroke.y0) * t;
    const minX = Math.max(0, Math.floor(cx - radius));
    const maxX = Math.min(state.width - 1, Math.ceil(cx + radius));
    const minY = Math.max(0, Math.floor(cy - radius));
    const maxY = Math.min(state.height - 1, Math.ceil(cy + radius));
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const d = Math.hypot(x - cx, y - cy);
        if (d > radius) continue;
        const falloff = 1 - d / radius;
        const index = y * state.width + x;
        state.depth[index] = Math.min(1.8, state.depth[index]! + energy * 0.28 * falloff);
        state.dark[index] = 1 - Math.exp(-state.depth[index]! * 2.4);
      }
    }
  }
  if (state.dirtyMaxX < state.dirtyMinX) {
    state.dirtyMinX = Math.max(0, Math.floor(Math.min(stroke.x0, stroke.x1) - radius - 1));
    state.dirtyMinY = Math.max(0, Math.floor(Math.min(stroke.y0, stroke.y1) - radius - 1));
    state.dirtyMaxX = Math.min(state.width - 1, Math.ceil(Math.max(stroke.x0, stroke.x1) + radius + 1));
    state.dirtyMaxY = Math.min(state.height - 1, Math.ceil(Math.max(stroke.y0, stroke.y1) + radius + 1));
  } else {
    state.dirtyMinX = Math.min(state.dirtyMinX, Math.max(0, Math.floor(Math.min(stroke.x0, stroke.x1) - radius - 1)));
    state.dirtyMinY = Math.min(state.dirtyMinY, Math.max(0, Math.floor(Math.min(stroke.y0, stroke.y1) - radius - 1)));
    state.dirtyMaxX = Math.max(state.dirtyMaxX, Math.min(state.width - 1, Math.ceil(Math.max(stroke.x0, stroke.x1) + radius + 1)));
    state.dirtyMaxY = Math.max(state.dirtyMaxY, Math.min(state.height - 1, Math.ceil(Math.max(stroke.y0, stroke.y1) + radius + 1)));
  }
}

export function paintSimBurn(
  state: SimBurnState,
  material: SimMaterial,
  pixels: Uint8ClampedArray,
  rect?: { minX: number; minY: number; maxX: number; maxY: number },
): void {
  const minX = rect ? Math.max(0, rect.minX) : 0;
  const minY = rect ? Math.max(0, rect.minY) : 0;
  const maxX = rect ? Math.min(state.width - 1, rect.maxX) : state.width - 1;
  const maxY = rect ? Math.min(state.height - 1, rect.maxY) : state.height - 1;
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const i = y * state.width + x;
      const t = state.dark[i]!;
      const grain = materialGrain(material.id, x, y);
      const o = i * 4;
      pixels[o] = clampByte(material.base[0] + (material.burn[0] - material.base[0]) * t + grain);
      pixels[o + 1] = clampByte(material.base[1] + (material.burn[1] - material.base[1]) * t + grain * 0.8);
      pixels[o + 2] = clampByte(material.base[2] + (material.burn[2] - material.base[2]) * t + grain * 0.55);
      pixels[o + 3] = 255;
    }
  }
}

function materialGrain(id: SimMaterial["id"], x: number, y: number): number {
  const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  const noise = (n - Math.floor(n) - 0.5) * 18;
  if (id === "wood" || id === "cardboard") return Math.sin(y * 0.35 + Math.sin(x * 0.08) * 2) * 10 + noise * 0.4;
  if (id === "marble") return Math.sin(x * 0.11 + y * 0.07) * 8 + noise * 0.3;
  if (id === "leather") return noise * 0.7;
  if (id === "slate") return noise * 0.45;
  if (id === "metal") return Math.sin(x * 0.4) * 4;
  return noise * 0.25;
}

function clampByte(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

export function maxDepth(state: SimBurnState): number {
  let max = 0;
  for (const value of state.depth) if (value > max) max = value;
  return max;
}
