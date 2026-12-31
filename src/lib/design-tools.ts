import type { Polyline } from "./image-gcode";
import { strokeTextPolylines } from "./stroke-font";

function bounds(lines: readonly Polyline[]): { minX: number; minY: number; maxX: number; maxY: number } {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const line of lines) {
    for (const point of line.points) {
      minX = Math.min(minX, point.x);
      minY = Math.min(minY, point.y);
      maxX = Math.max(maxX, point.x);
      maxY = Math.max(maxY, point.y);
    }
  }
  return { minX, minY, maxX, maxY };
}

/** Repeat a drawing in a grid. Gap is the clear space between copies, in the drawing's units. */
export function arrayPolylines(lines: readonly Polyline[], columns: number, rows: number, gap: number): { lines: Polyline[]; width: number; height: number } {
  const box = bounds(lines);
  const width = Math.max(1, box.maxX - box.minX);
  const height = Math.max(1, box.maxY - box.minY);
  const cols = Math.max(1, Math.min(8, Math.round(columns)));
  const rowCount = Math.max(1, Math.min(8, Math.round(rows)));
  const out: Polyline[] = [];
  for (let row = 0; row < rowCount; row++) {
    for (let col = 0; col < cols; col++) {
      const dx = col * (width + gap) - box.minX;
      const dy = row * (height + gap) - box.minY;
      for (const line of lines) {
        out.push({ points: line.points.map((point) => ({ x: point.x + dx, y: point.y + dy })) });
      }
    }
  }
  return {
    lines: out,
    width: cols * width + (cols - 1) * gap,
    height: rowCount * height + (rowCount - 1) * gap,
  };
}

/** Bend any drawing onto an arc. Radius is in millimeters. */
export function arcPolylines(lines: readonly Polyline[], width: number, height: number, radiusMm: number): { lines: Polyline[]; width: number; height: number } {
  const radius = Math.max(height * 2, radiusMm);
  const span = width / radius;
  const start = -span / 2;
  const bent = lines.map((line) => ({
    points: line.points.map((point) => {
      const angle = start + point.x / radius;
      const r = radius + (point.y - height / 2);
      return { x: Math.sin(angle) * r, y: Math.cos(angle) * r };
    }),
  }));
  const box = bounds(bent);
  for (const line of bent) {
    for (const point of line.points) {
      point.x -= box.minX;
      point.y -= box.minY;
    }
  }
  return { lines: bent, width: Math.max(1, box.maxX - box.minX), height: Math.max(1, box.maxY - box.minY) };
}

/** Place stroke text along an arc. Radius is in millimeters. */
export function arcTextPolylines(text: string, sizeMm: number, radiusMm: number): { lines: Polyline[]; width: number; height: number } {
  const flat = strokeTextPolylines(text, sizeMm);
  return arcPolylines(flat.lines, flat.width, flat.height, radiusMm);
}

function closed(line: Polyline): boolean {
  if (line.points.length < 3) return false;
  const first = line.points[0]!;
  const last = line.points[line.points.length - 1]!;
  return Math.hypot(first.x - last.x, first.y - last.y) < 0.05;
}

/** Offset a closed outline by the laser kerf. Positive grows the cut, negative shrinks it. */
export function offsetClosedPolylines(lines: readonly Polyline[], kerfMm: number): Polyline[] {
  if (!kerfMm) return lines.map((line) => ({ points: line.points.map((point) => ({ ...point })) }));
  return lines.map((line) => {
    if (!closed(line)) return { points: line.points.map((point) => ({ ...point })) };
    const points = line.points.slice(0, -1);
    const out = points.map((point, index) => {
      const prev = points[(index + points.length - 1) % points.length]!;
      const next = points[(index + 1) % points.length]!;
      const ax = point.x - prev.x;
      const ay = point.y - prev.y;
      const bx = next.x - point.x;
      const by = next.y - point.y;
      const al = Math.hypot(ax, ay) || 1;
      const bl = Math.hypot(bx, by) || 1;
      let nx = -(ay / al) - (by / bl);
      let ny = ax / al + bx / bl;
      const nl = Math.hypot(nx, ny) || 1;
      nx /= nl;
      ny /= nl;
      return { x: point.x - nx * kerfMm, y: point.y - ny * kerfMm };
    });
    out.push({ ...out[0]! });
    return { points: out };
  });
}

export interface SavedProject {
  name: string;
  savedAt: number;
  sourceKind: string;
  sourceName: string;
  sourceText: string;
  lines: Polyline[] | null;
  width: number;
  height: number;
}

const PROJECT_KEY = "robotdriver-project";

export function saveProject(project: SavedProject, store: Storage = localStorage): void {
  store.setItem(PROJECT_KEY, JSON.stringify(project));
}

export function loadProject(store: Storage = localStorage): SavedProject | null {
  const raw = store.getItem(PROJECT_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as SavedProject;
    if (!parsed || typeof parsed.name !== "string") return null;
    return parsed;
  } catch {
    return null;
  }
}
