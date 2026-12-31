import type { Point2 } from "./contour";
import type { Polyline } from "./image-gcode";
import { MAT_HEIGHT_MM, MAT_WIDTH_MM } from "./mat-synth";

export const SNOWFLAKE_DEFAULT_MM = 25.4;
export const LETTER_WIDTH_MM = 215.9;
export const LETTER_HEIGHT_MM = 279.4;
export const SHEET_MARGIN_MM = 4;
export const DEFAULT_GAP_MM = 3;
export const TAB_MM = 0.8;
export const PAPER_LASER_MOVE_MM = 3;

export interface SnowflakeCut {
  seed: number;
  sizeMm: number;
  outer: Polyline;
  inners: Polyline[];
}

export interface SheetFill {
  lines: Polyline[];
  width: number;
  height: number;
  count: number;
  skipped: number;
}

export interface SheetSpec {
  widthMm: number;
  heightMm: number;
  marginMm: number;
  gapMm: number;
  sizeMm: number;
  tabs: boolean;
  /** Return false when a design point is outside the reachable sheet. */
  keep?: (point: Point2) => boolean;
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let next = Math.imul(state ^ (state >>> 15), 1 | state);
    next ^= next + Math.imul(next ^ (next >>> 7), 61 | next);
    return ((next ^ (next >>> 14)) >>> 0) / 4294967296;
  };
}

function rotate(point: Point2, turns: number, center: Point2): Point2 {
  const angle = (turns * Math.PI) / 3;
  const x = point.x - center.x;
  const y = point.y - center.y;
  return {
    x: center.x + x * Math.cos(angle) - y * Math.sin(angle),
    y: center.y + x * Math.sin(angle) + y * Math.cos(angle),
  };
}

function hexagon(radius: number, center: Point2, rotation = Math.PI / 6): Polyline {
  const points: Point2[] = [];
  for (let i = 0; i <= 6; i++) {
    const angle = rotation + (i * Math.PI) / 3;
    points.push({ x: center.x + Math.cos(angle) * radius, y: center.y + Math.sin(angle) * radius });
  }
  return { points };
}

/** One arm, drawn in a frame where +Y runs out along the arm and the hub is at the origin. */
function armHalf(rand: () => number, sizeMm: number): { right: Point2[]; tip: Point2; left: Point2[] } {
  const reach = sizeMm * 0.5;
  const hub = sizeMm * (0.11 + rand() * 0.03);
  const width = sizeMm * (0.035 + rand() * 0.02);
  const spurCount = 2 + Math.floor(rand() * 3);
  const spurLen = sizeMm * (0.07 + rand() * 0.05);
  const spurRise = sizeMm * (0.018 + rand() * 0.012);
  const right: Point2[] = [{ x: width, y: hub }];
  for (let i = 0; i < spurCount; i++) {
    const along = hub + ((i + 1) / (spurCount + 1)) * (reach - hub - sizeMm * 0.06);
    right.push({ x: width, y: along - spurRise });
    right.push({ x: width + spurLen, y: along });
    right.push({ x: width, y: along + spurRise });
  }
  const tip = { x: 0, y: reach };
  const left = right.map((point) => ({ x: -point.x, y: point.y })).reverse();
  return { right, tip, left };
}

function placeArm(points: readonly Point2[], arm: number, center: Point2): Point2[] {
  return points.map((point) => rotate({ x: center.x + point.x, y: center.y + point.y }, arm, center));
}

export function makeSnowflake(seed: number, sizeMm = SNOWFLAKE_DEFAULT_MM): SnowflakeCut {
  const size = Math.max(8, sizeMm);
  const rand = mulberry32(seed || 1);
  const center = { x: size / 2, y: size / 2 };
  const arm = armHalf(rand, size);
  const hub = size * 0.12;
  const outer: Point2[] = [];
  for (let i = 0; i < 6; i++) {
    outer.push(...placeArm(arm.right, i, center));
    outer.push(...placeArm([arm.tip], i, center));
    outer.push(...placeArm(arm.left, i, center));
    const next = (i + 1) % 6;
    const from = placeArm([{ x: -arm.right[0]!.x, y: arm.right[0]!.y }], i, center)[0]!;
    const to = placeArm([arm.right[0]!], next, center)[0]!;
    outer.push(from, to);
  }
  if (outer.length) outer.push({ ...outer[0]! });
  const span = Math.max(
    Math.max(...outer.map((point) => point.x)) - Math.min(...outer.map((point) => point.x)),
    Math.max(...outer.map((point) => point.y)) - Math.min(...outer.map((point) => point.y)),
  );
  const scale = span > 1e-6 ? size / span : 1;
  const fit = (point: Point2): Point2 => ({
    x: center.x + (point.x - center.x) * scale,
    y: center.y + (point.y - center.y) * scale,
  });
  for (let i = 0; i < outer.length; i++) outer[i] = fit(outer[i]!);

  const hole = hexagon(hub * 0.42 * scale, center);
  const inners: Polyline[] = [hole];
  const diamond = size * (0.028 + rand() * 0.012);
  const along = (hub + (size * 0.5 - hub) * 0.42) * scale;
  for (let i = 0; i < 6; i++) {
    const mid = rotate({ x: center.x, y: center.y + along }, i, center);
    inners.push({
      points: [
        { x: mid.x, y: mid.y + diamond },
        { x: mid.x + diamond * 0.7, y: mid.y },
        { x: mid.x, y: mid.y - diamond },
        { x: mid.x - diamond * 0.7, y: mid.y },
        { x: mid.x, y: mid.y + diamond },
      ],
    });
  }
  return { seed: seed >>> 0, sizeMm: size, outer: { points: outer }, inners };
}

function pathLength(points: readonly Point2[]): number {
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    length += Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.y - points[i - 1]!.y);
  }
  return length;
}

function pointAlong(points: readonly Point2[], distance: number): Point2 {
  let left = distance;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const span = Math.hypot(b.x - a.x, b.y - a.y);
    if (left <= span || i === points.length - 1) {
      const t = span < 1e-6 ? 0 : Math.min(1, left / span);
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    left -= span;
  }
  return points[points.length - 1]!;
}

/** Split a closed outline into open cuts, leaving tiny holding tabs. */
export function tabOutline(outline: Polyline, tabMm = TAB_MM, tabs = 3): Polyline[] {
  const points = outline.points;
  if (points.length < 4 || tabs < 1) return [outline];
  const total = pathLength(points);
  if (total < tabMm * tabs * 4) return [outline];
  const cuts: Polyline[] = [];
  const usable = total - tabMm * tabs;
  const span = usable / tabs;
  let cursor = tabMm / 2;
  for (let i = 0; i < tabs; i++) {
    const start = cursor;
    const end = cursor + span;
    const piece: Point2[] = [pointAlong(points, start)];
    let walked = 0;
    for (let p = 1; p < points.length; p++) {
      const a = points[p - 1]!;
      const b = points[p]!;
      const step = Math.hypot(b.x - a.x, b.y - a.y);
      const next = walked + step;
      if (next > start && walked < end) {
        if (walked >= start) piece.push(a);
        if (next <= end) piece.push(b);
      }
      walked = next;
    }
    piece.push(pointAlong(points, end));
    if (piece.length >= 2) cuts.push({ points: piece });
    cursor = end + tabMm;
  }
  return cuts;
}

function startOf(line: Polyline): Point2 {
  return line.points[0] ?? { x: 0, y: 0 };
}

function reverseLine(line: Polyline): Polyline {
  return { points: [...line.points].reverse() };
}

/** Nearest-neighbor order. Inner cuts stay ahead of outer outlines. */
export function orderCutPaths(inners: readonly Polyline[], outers: readonly Polyline[], start: Point2 = { x: 0, y: 0 }): Polyline[] {
  const order = (lines: readonly Polyline[], from: Point2): { lines: Polyline[]; end: Point2 } => {
    const left = lines.map((line) => ({ points: [...line.points] }));
    const ordered: Polyline[] = [];
    let cursor = from;
    while (left.length) {
      let best = 0;
      let bestDist = Infinity;
      let flip = false;
      for (let i = 0; i < left.length; i++) {
        const line = left[i]!;
        const head = startOf(line);
        const tail = line.points[line.points.length - 1] ?? head;
        const dHead = Math.hypot(head.x - cursor.x, head.y - cursor.y);
        const dTail = Math.hypot(tail.x - cursor.x, tail.y - cursor.y);
        if (dHead < bestDist) {
          best = i;
          bestDist = dHead;
          flip = false;
        }
        if (dTail < bestDist) {
          best = i;
          bestDist = dTail;
          flip = true;
        }
      }
      const chosen = flip ? reverseLine(left[best]!) : left[best]!;
      left.splice(best, 1);
      ordered.push(chosen);
      cursor = chosen.points[chosen.points.length - 1] ?? cursor;
    }
    return { lines: ordered, end: cursor };
  };
  const inner = order(inners, start);
  const outer = order(outers, inner.end);
  return [...inner.lines, ...outer.lines];
}

export function snowflakeLines(cut: SnowflakeCut, tabs: boolean): Polyline[] {
  const outers = tabs ? tabOutline(cut.outer) : [cut.outer];
  return orderCutPaths(cut.inners, outers);
}

function translate(line: Polyline, dx: number, dy: number): Polyline {
  return { points: line.points.map((point) => ({ x: point.x + dx, y: point.y + dy })) };
}

function insideSheet(line: Polyline, sheet: SheetSpec): boolean {
  const min = sheet.marginMm;
  const maxX = sheet.widthMm - sheet.marginMm;
  const maxY = sheet.heightMm - sheet.marginMm;
  return line.points.every((point) => {
    if (point.x < min || point.y < min || point.x > maxX || point.y > maxY) return false;
    return sheet.keep ? sheet.keep(point) : true;
  });
}

export function defaultLetterSheet(): { widthMm: number; heightMm: number } {
  return {
    widthMm: Math.min(LETTER_WIDTH_MM, MAT_WIDTH_MM),
    heightMm: Math.min(LETTER_HEIGHT_MM, MAT_HEIGHT_MM),
  };
}

export function fillSheet(cut: SnowflakeCut, sheet: SheetSpec): SheetFill {
  const cell = sheet.sizeMm + sheet.gapMm;
  const innerW = sheet.widthMm - sheet.marginMm * 2;
  const innerH = sheet.heightMm - sheet.marginMm * 2;
  const cols = Math.max(0, Math.floor((innerW + sheet.gapMm) / cell));
  const rows = Math.max(0, Math.floor((innerH + sheet.gapMm) / cell));
  const gridW = cols * sheet.sizeMm + Math.max(0, cols - 1) * sheet.gapMm;
  const gridH = rows * sheet.sizeMm + Math.max(0, rows - 1) * sheet.gapMm;
  const originX = (sheet.widthMm - gridW) / 2;
  const originY = (sheet.heightMm - gridH) / 2;
  const inners: Polyline[] = [];
  const outers: Polyline[] = [];
  let count = 0;
  let skipped = 0;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const dx = originX + col * cell;
      const dy = originY + row * cell;
      const outer = translate(cut.outer, dx, dy);
      const holes = cut.inners.map((line) => translate(line, dx, dy));
      if (!insideSheet(outer, sheet) || holes.some((line) => !insideSheet(line, sheet))) {
        skipped += 1;
        continue;
      }
      count += 1;
      inners.push(...holes);
      outers.push(...(sheet.tabs ? tabOutline(outer) : [outer]));
    }
  }
  return {
    lines: orderCutPaths(inners, outers),
    width: sheet.widthMm,
    height: sheet.heightMm,
    count,
    skipped,
  };
}

export function snowflakeCountLabel(count: number, seconds: number): string {
  const time = seconds < 45 ? "under a minute" : `about ${Math.max(1, Math.round(seconds / 60))} min`;
  return `${count} snowflake${count === 1 ? "" : "s"}, ${time}`;
}

export function paperTestSquare(sizeMm = 20): { lines: Polyline[]; width: number; height: number } {
  const s = Math.max(8, sizeMm);
  return {
    width: s,
    height: s,
    lines: [{ points: [{ x: 0, y: 0 }, { x: s, y: 0 }, { x: s, y: s }, { x: 0, y: s }, { x: 0, y: 0 }] }],
  };
}
