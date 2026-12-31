import type { Polyline } from "./image-gcode";
import { fillPolylines } from "./vector-fill";

export type LayerMode = "line" | "fill" | "image";

export interface CanvasObject {
  id: string;
  name: string;
  lines: Polyline[];
  width: number;
  height: number;
  x: number;
  y: number;
  scale: number;
  rotationDeg: number;
  mode: LayerMode;
  powerPercent: number;
  speedMmMin: number;
  passes: number;
  fillIntervalMm: number;
  fillAngleDeg: number;
  bidirectional: boolean;
  overscanMm: number;
}

export interface CanvasDoc {
  objects: CanvasObject[];
  selectedId: string | null;
}

export function emptyCanvas(): CanvasDoc {
  return { objects: [], selectedId: null };
}

export function cloneDoc(doc: CanvasDoc): CanvasDoc {
  return {
    selectedId: doc.selectedId,
    objects: doc.objects.map((object) => ({
      ...object,
      lines: object.lines.map((line) => ({ points: line.points.map((point) => ({ ...point })) })),
    })),
  };
}

let nextId = 1;

export function makeObject(
  name: string,
  lines: Polyline[],
  width: number,
  height: number,
  defaults: Partial<CanvasObject> = {},
): CanvasObject {
  const id = defaults.id ?? `obj-${nextId++}`;
  return {
    id,
    name,
    lines,
    width: Math.max(1, width),
    height: Math.max(1, height),
    x: defaults.x ?? 0,
    y: defaults.y ?? 0,
    scale: defaults.scale ?? 1,
    rotationDeg: defaults.rotationDeg ?? 0,
    mode: defaults.mode ?? "line",
    powerPercent: defaults.powerPercent ?? 70,
    speedMmMin: defaults.speedMmMin ?? 1800,
    passes: defaults.passes ?? 1,
    fillIntervalMm: defaults.fillIntervalMm ?? 0.4,
    fillAngleDeg: defaults.fillAngleDeg ?? 0,
    bidirectional: defaults.bidirectional ?? true,
    overscanMm: defaults.overscanMm ?? 0,
  };
}

function rotatePoint(point: { x: number; y: number }, deg: number): { x: number; y: number } {
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return { x: point.x * cos - point.y * sin, y: point.x * sin + point.y * cos };
}

/** Local drawing point to canvas millimeters. Object x/y is the unrotated lower-left before scale. */
export function objectPoint(object: CanvasObject, point: { x: number; y: number }): { x: number; y: number } {
  const scaled = { x: point.x * object.scale, y: point.y * object.scale };
  const center = { x: (object.width * object.scale) / 2, y: (object.height * object.scale) / 2 };
  const spun = rotatePoint({ x: scaled.x - center.x, y: scaled.y - center.y }, object.rotationDeg);
  return { x: object.x + center.x + spun.x, y: object.y + center.y + spun.y };
}

export function objectBounds(object: CanvasObject): { minX: number; minY: number; maxX: number; maxY: number } {
  const corners = [
    objectPoint(object, { x: 0, y: 0 }),
    objectPoint(object, { x: object.width, y: 0 }),
    objectPoint(object, { x: object.width, y: object.height }),
    objectPoint(object, { x: 0, y: object.height }),
  ];
  return {
    minX: Math.min(...corners.map((point) => point.x)),
    minY: Math.min(...corners.map((point) => point.y)),
    maxX: Math.max(...corners.map((point) => point.x)),
    maxY: Math.max(...corners.map((point) => point.y)),
  };
}

export function worldLines(object: CanvasObject): Polyline[] {
  const lines = object.lines.map((line) => ({ points: line.points.map((point) => objectPoint(object, point)) }));
  if (object.mode === "line") return lines;
  return fillPolylines(lines, {
    intervalMm: object.fillIntervalMm,
    angleDeg: object.fillAngleDeg + object.rotationDeg,
    bidirectional: object.bidirectional,
    overscanMm: object.overscanMm,
  });
}

export function canvasBounds(doc: CanvasDoc): { width: number; height: number; minX: number; minY: number } {
  if (!doc.objects.length) return { width: 40, height: 40, minX: 0, minY: 0 };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const object of doc.objects) {
    const box = objectBounds(object);
    minX = Math.min(minX, box.minX);
    minY = Math.min(minY, box.minY);
    maxX = Math.max(maxX, box.maxX);
    maxY = Math.max(maxY, box.maxY);
  }
  return { width: Math.max(1, maxX - minX), height: Math.max(1, maxY - minY), minX, minY };
}

export function flattenCanvas(doc: CanvasDoc): { lines: Polyline[]; width: number; height: number } {
  const box = canvasBounds(doc);
  const lines: Polyline[] = [];
  for (const object of doc.objects) {
    for (const line of worldLines(object)) {
      lines.push({
        points: line.points.map((point) => ({ x: point.x - box.minX, y: point.y - box.minY })),
      });
    }
  }
  return { lines, width: box.width, height: box.height };
}

export function snapValue(value: number, gridMm: number): number {
  if (!(gridMm > 0)) return value;
  return Math.round(value / gridMm) * gridMm;
}

export function moveObject(object: CanvasObject, x: number, y: number, gridMm: number): void {
  object.x = snapValue(x, gridMm);
  object.y = snapValue(y, gridMm);
}

export function hitObject(doc: CanvasDoc, point: { x: number; y: number }): CanvasObject | null {
  for (let i = doc.objects.length - 1; i >= 0; i--) {
    const object = doc.objects[i]!;
    const box = objectBounds(object);
    if (point.x >= box.minX - 1 && point.x <= box.maxX + 1 && point.y >= box.minY - 1 && point.y <= box.maxY + 1) return object;
  }
  return null;
}

export type AlignEdge = "left" | "center" | "right" | "top" | "middle" | "bottom";

export function alignObjects(doc: CanvasDoc, edge: AlignEdge): void {
  if (doc.objects.length < 2) return;
  const boxes = doc.objects.map((object) => ({ object, box: objectBounds(object) }));
  const minX = Math.min(...boxes.map((item) => item.box.minX));
  const maxX = Math.max(...boxes.map((item) => item.box.maxX));
  const minY = Math.min(...boxes.map((item) => item.box.minY));
  const maxY = Math.max(...boxes.map((item) => item.box.maxY));
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;
  for (const item of boxes) {
    const width = item.box.maxX - item.box.minX;
    const height = item.box.maxY - item.box.minY;
    if (edge === "left") item.object.x += minX - item.box.minX;
    if (edge === "right") item.object.x += maxX - item.box.maxX;
    if (edge === "center") item.object.x += midX - (item.box.minX + width / 2);
    if (edge === "bottom") item.object.y += minY - item.box.minY;
    if (edge === "top") item.object.y += maxY - item.box.maxY;
    if (edge === "middle") item.object.y += midY - (item.box.minY + height / 2);
  }
}

export function distributeObjects(doc: CanvasDoc, axis: "x" | "y"): void {
  if (doc.objects.length < 2) return;
  const items = doc.objects
    .map((object) => ({ object, box: objectBounds(object) }))
    .sort((a, b) => (axis === "x" ? a.box.minX - b.box.minX : a.box.minY - b.box.minY));
  const first = items[0]!;
  const last = items[items.length - 1]!;
  const start = axis === "x" ? first.box.minX : first.box.minY;
  const end = axis === "x" ? last.box.maxX : last.box.maxY;
  const span = items.reduce((sum, item) => sum + (axis === "x" ? item.box.maxX - item.box.minX : item.box.maxY - item.box.minY), 0);
  const gap = (end - start - span) / (items.length - 1);
  let cursor = start;
  for (const item of items) {
    const size = axis === "x" ? item.box.maxX - item.box.minX : item.box.maxY - item.box.minY;
    const current = axis === "x" ? item.box.minX : item.box.minY;
    const delta = cursor - current;
    if (axis === "x") item.object.x += delta;
    else item.object.y += delta;
    cursor += size + gap;
  }
}

export class CanvasHistory {
  private past: CanvasDoc[] = [];
  private future: CanvasDoc[] = [];

  push(doc: CanvasDoc): void {
    this.past.push(cloneDoc(doc));
    if (this.past.length > 40) this.past.shift();
    this.future = [];
  }

  undo(current: CanvasDoc): CanvasDoc | null {
    const previous = this.past.pop();
    if (!previous) return null;
    this.future.push(cloneDoc(current));
    return previous;
  }

  redo(current: CanvasDoc): CanvasDoc | null {
    const next = this.future.pop();
    if (!next) return null;
    this.past.push(cloneDoc(current));
    return next;
  }
}
