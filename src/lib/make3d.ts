import type { DesignMask } from "./design-mask";

export type Make3dMode = "raised" | "engraved" | "lithophane" | "cutter" | "keychain";

export interface Make3dOptions {
  mode: Make3dMode;
  sizeMm: number;
  baseMm: number;
  reliefMm: number;
  borderMm: number;
  stamp?: boolean;
}

export interface HeightField {
  cols: number;
  rows: number;
  widthMm: number;
  heightMm: number;
  top: Float32Array;
  solid: Uint8Array;
}

export interface StlTriangle {
  normal: [number, number, number];
  a: [number, number, number];
  b: [number, number, number];
  c: [number, number, number];
}

const GRID = 88;

export function buildHeightField(mask: DesignMask, options: Make3dOptions): HeightField {
  const aspect = mask.height / Math.max(1, mask.width);
  const widthMm = Math.max(20, options.sizeMm);
  const holeBand = options.mode === "keychain" ? Math.max(11, options.borderMm * 2 + 8) : 0;
  const heightMm = Math.max(16, widthMm * aspect + holeBand);
  const cols = GRID;
  const rows = Math.max(28, Math.round(GRID * (heightMm / widthMm)));
  const top = new Float32Array(cols * rows);
  const solid = new Uint8Array(cols * rows);
  const border = Math.max(0, options.borderMm);
  const base = Math.max(0.8, options.baseMm);
  const relief = Math.max(0.2, options.reliefMm);
  const cutter = options.mode === "cutter" && !options.stamp;

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const u = x / (cols - 1);
      const v = y / (rows - 1);
      const designV = holeBand > 0 ? (v * heightMm - holeBand) / Math.max(1, heightMm - holeBand) : v;
      const mark = designV < 0 || designV > 1 ? 0 : sampleMask(mask, options.stamp ? 1 - u : u, designV);
      const edgeMm = Math.min(u * widthMm, v * heightMm, (1 - u) * widthMm, (1 - v) * heightMm);
      const edge = edgeMm < border;
      const i = y * cols + x;
      solid[i] = 1;
      if (options.mode === "lithophane") {
        top[i] = base + mark * relief;
      } else if (options.mode === "engraved") {
        top[i] = edge ? base + relief : base + relief * (1 - mark);
      } else if (cutter) {
        const wall = outlineWall(mask, u, v);
        solid[i] = wall ? 1 : 0;
        top[i] = base + relief;
      } else if (options.mode === "keychain") {
        const holeR = Math.min(3.6, widthMm * 0.07, holeBand * 0.28);
        const hx = widthMm * 0.5;
        const hy = holeBand * 0.48;
        const hole = Math.hypot(u * widthMm - hx, v * heightMm - hy) < holeR;
        solid[i] = hole ? 0 : 1;
        top[i] = hole ? 0 : base + (edge ? 0 : mark * relief);
      } else {
        top[i] = edge ? base : base + mark * relief;
      }
    }
  }

  if (cutter) thickenWall(solid, cols, rows);
  if (options.mode === "keychain") keepLargest(solid, cols, rows);
  return { cols, rows, widthMm, heightMm, top, solid };
}

function sampleMask(mask: DesignMask, u: number, v: number): number {
  const x = Math.min(mask.width - 1, Math.max(0, Math.floor(u * mask.width)));
  const y = Math.min(mask.height - 1, Math.max(0, Math.floor(v * mask.height)));
  return mask.values[y * mask.width + x] ?? 0;
}

function outlineWall(mask: DesignMask, u: number, v: number): boolean {
  const mark = sampleMask(mask, u, v);
  if (mark <= 0.32) return false;
  const du = 1.6 / mask.width;
  const dv = 1.6 / mask.height;
  return sampleMask(mask, u - du, v) <= 0.32
    || sampleMask(mask, u + du, v) <= 0.32
    || sampleMask(mask, u, v - dv) <= 0.32
    || sampleMask(mask, u, v + dv) <= 0.32
    || u < du || v < dv || u > 1 - du || v > 1 - dv;
}

function thickenWall(solid: Uint8Array, cols: number, rows: number): void {
  const next = solid.slice();
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (solid[y * cols + x]) continue;
      let near = false;
      for (let dy = -1; dy <= 1 && !near; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
          if (solid[ny * cols + nx]) near = true;
        }
      }
      if (near) next[y * cols + x] = 1;
    }
  }
  solid.set(next);
}

function keepLargest(solid: Uint8Array, cols: number, rows: number): void {
  const seen = new Uint8Array(solid.length);
  let best: number[] = [];
  for (let i = 0; i < solid.length; i++) {
    if (!solid[i] || seen[i]) continue;
    const stack = [i];
    const cells: number[] = [];
    seen[i] = 1;
    while (stack.length) {
      const cur = stack.pop()!;
      cells.push(cur);
      const x = cur % cols;
      const y = Math.floor(cur / cols);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
        const ni = ny * cols + nx;
        if (!solid[ni] || seen[ni]) continue;
        seen[ni] = 1;
        stack.push(ni);
      }
    }
    if (cells.length > best.length) best = cells;
  }
  solid.fill(0);
  for (const i of best) solid[i] = 1;
}

export function heightFieldTriangles(field: HeightField): StlTriangle[] {
  const tris: StlTriangle[] = [];
  const xOf = (x: number) => (x / (field.cols - 1)) * field.widthMm;
  const yOf = (y: number) => (y / (field.rows - 1)) * field.heightMm;
  const at = (x: number, y: number) => y * field.cols + x;
  const vertexSolid = (x: number, y: number) => x >= 0 && y >= 0 && x < field.cols && y < field.rows && field.solid[at(x, y)] === 1;
  const cellSolid = (x: number, y: number) => vertexSolid(x, y) && vertexSolid(x + 1, y) && vertexSolid(x, y + 1) && vertexSolid(x + 1, y + 1);
  const topAt = (x: number, y: number): [number, number, number] => [xOf(x), yOf(y), Math.max(0.4, field.top[at(x, y)]!)];
  const botAt = (x: number, y: number): [number, number, number] => [xOf(x), yOf(y), 0];

  for (let y = 0; y < field.rows - 1; y++) {
    for (let x = 0; x < field.cols - 1; x++) {
      if (!cellSolid(x, y)) continue;
      const p00 = topAt(x, y);
      const p10 = topAt(x + 1, y);
      const p01 = topAt(x, y + 1);
      const p11 = topAt(x + 1, y + 1);
      const b00 = botAt(x, y);
      const b10 = botAt(x + 1, y);
      const b01 = botAt(x, y + 1);
      const b11 = botAt(x + 1, y + 1);
      pushQuad(tris, p00, p10, p11, p01);
      pushQuad(tris, b00, b01, b11, b10);
      if (!cellSolid(x, y - 1)) pushQuad(tris, p00, b00, b10, p10);
      if (!cellSolid(x, y + 1)) pushQuad(tris, p01, p11, b11, b01);
      if (!cellSolid(x - 1, y)) pushQuad(tris, p00, p01, b01, b00);
      if (!cellSolid(x + 1, y)) pushQuad(tris, p10, b10, b11, p11);
    }
  }
  return tris;
}

function pushQuad(
  tris: StlTriangle[],
  a: [number, number, number],
  b: [number, number, number],
  c: [number, number, number],
  d: [number, number, number],
): void {
  tris.push(triangle(a, b, c), triangle(a, c, d));
}

function triangle(a: [number, number, number], b: [number, number, number], c: [number, number, number]): StlTriangle {
  const ux = b[0] - a[0];
  const uy = b[1] - a[1];
  const uz = b[2] - a[2];
  const vx = c[0] - a[0];
  const vy = c[1] - a[1];
  const vz = c[2] - a[2];
  let nx = uy * vz - uz * vy;
  let ny = uz * vx - ux * vz;
  let nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz) || 1;
  return { normal: [nx / len, ny / len, nz / len], a, b, c };
}

export function writeBinaryStl(triangles: readonly StlTriangle[]): ArrayBuffer {
  const buffer = new ArrayBuffer(84 + triangles.length * 50);
  const view = new DataView(buffer);
  const header = "RobotDriver Make 3D";
  for (let i = 0; i < header.length; i++) view.setUint8(i, header.charCodeAt(i));
  view.setUint32(80, triangles.length, true);
  let offset = 84;
  for (const tri of triangles) {
    for (const value of tri.normal) {
      view.setFloat32(offset, value, true);
      offset += 4;
    }
    for (const point of [tri.a, tri.b, tri.c]) {
      for (const value of point) {
        view.setFloat32(offset, value, true);
        offset += 4;
      }
    }
    view.setUint16(offset, 0, true);
    offset += 2;
  }
  return buffer;
}

export function make3dStl(mask: DesignMask, options: Make3dOptions): ArrayBuffer {
  return writeBinaryStl(heightFieldTriangles(buildHeightField(mask, options)));
}

export function stlTriangleCount(buffer: ArrayBuffer): number {
  return new DataView(buffer).getUint32(80, true);
}

export function readBinaryStl(buffer: ArrayBuffer): StlTriangle[] {
  const view = new DataView(buffer);
  const count = view.getUint32(80, true);
  const tris: StlTriangle[] = [];
  let offset = 84;
  for (let i = 0; i < count; i++) {
    const normal: [number, number, number] = [view.getFloat32(offset, true), view.getFloat32(offset + 4, true), view.getFloat32(offset + 8, true)];
    offset += 12;
    const pts: [number, number, number][] = [];
    for (let p = 0; p < 3; p++) {
      pts.push([view.getFloat32(offset, true), view.getFloat32(offset + 4, true), view.getFloat32(offset + 8, true)]);
      offset += 12;
    }
    offset += 2;
    tris.push({ normal, a: pts[0]!, b: pts[1]!, c: pts[2]! });
  }
  return tris;
}

/** Each undirected edge must belong to exactly two triangles. */
export function stlIsManifold(triangles: readonly StlTriangle[]): boolean {
  const edges = new Map<string, number>();
  const key = (p: [number, number, number], q: [number, number, number]) => {
    const a = p.map((n) => n.toFixed(4)).join(",");
    const b = q.map((n) => n.toFixed(4)).join(",");
    return a < b ? `${a}|${b}` : `${b}|${a}`;
  };
  for (const tri of triangles) {
    if (samePoint(tri.a, tri.b) || samePoint(tri.b, tri.c) || samePoint(tri.c, tri.a)) return false;
    for (const [p, q] of [[tri.a, tri.b], [tri.b, tri.c], [tri.c, tri.a]] as const) {
      const id = key(p, q);
      edges.set(id, (edges.get(id) ?? 0) + 1);
    }
  }
  if (!edges.size) return false;
  for (const count of edges.values()) if (count !== 2) return false;
  return true;
}

function samePoint(a: [number, number, number], b: [number, number, number]): boolean {
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
}

export function fieldHeightRange(field: HeightField): { min: number; max: number } {
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < field.top.length; i++) {
    if (!field.solid[i]) continue;
    min = Math.min(min, field.top[i]!);
    max = Math.max(max, field.top[i]!);
  }
  return { min, max };
}
