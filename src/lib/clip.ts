import type { Point2 } from "./contour";
import { convexHull } from "./shape";

export function pointInPolygon(point: Point2, polygon: readonly Point2[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i]!;
    const b = polygon[j]!;
    const crosses = a.y > point.y !== b.y > point.y && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y || 1e-12) + a.x;
    if (crosses) inside = !inside;
  }
  return inside;
}

function cross(a: Point2, b: Point2, c: Point2): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function ensureCcw(polygon: readonly Point2[]): Point2[] {
  let area = 0;
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i]!;
    const b = polygon[(i + 1) % polygon.length]!;
    area += a.x * b.y - b.x * a.y;
  }
  return area < 0 ? [...polygon].reverse() : [...polygon];
}

function intersect(a: Point2, b: Point2, c: Point2, d: Point2): Point2 | null {
  const den = (a.x - b.x) * (c.y - d.y) - (a.y - b.y) * (c.x - d.x);
  if (Math.abs(den) < 1e-9) return null;
  const t = ((a.x - c.x) * (c.y - d.y) - (a.y - c.y) * (c.x - d.x)) / den;
  return { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) };
}

/** Inset a convex outline by moving each edge inward. */
export function insetConvex(polygon: readonly Point2[], margin: number): Point2[] | null {
  if (polygon.length < 3) return null;
  if (margin <= 0) return [...polygon];
  const poly = ensureCcw(polygon);
  const shifted: { a: Point2; b: Point2 }[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    shifted.push({
      a: { x: a.x + nx * margin, y: a.y + ny * margin },
      b: { x: b.x + nx * margin, y: b.y + ny * margin },
    });
  }
  const out: Point2[] = [];
  for (let i = 0; i < shifted.length; i++) {
    const prev = shifted[(i + shifted.length - 1) % shifted.length]!;
    const cur = shifted[i]!;
    const hit = intersect(prev.a, prev.b, cur.a, cur.b);
    if (!hit) return null;
    out.push(hit);
  }
  const cx = out.reduce((sum, point) => sum + point.x, 0) / out.length;
  const cy = out.reduce((sum, point) => sum + point.y, 0) / out.length;
  if (!pointInPolygon({ x: cx, y: cy }, out)) return null;
  for (let i = 0; i < out.length; i++) {
    if (cross(out[i]!, out[(i + 1) % out.length]!, out[(i + 2) % out.length]!) < -1e-6) return null;
  }
  return out;
}

function simplifyHull(polygon: readonly Point2[], minTurn = 0.08): Point2[] {
  if (polygon.length <= 4) return [...polygon];
  const kept: Point2[] = [];
  for (let i = 0; i < polygon.length; i++) {
    const prev = polygon[(i + polygon.length - 1) % polygon.length]!;
    const cur = polygon[i]!;
    const next = polygon[(i + 1) % polygon.length]!;
    const ax = cur.x - prev.x;
    const ay = cur.y - prev.y;
    const bx = next.x - cur.x;
    const by = next.y - cur.y;
    const denom = Math.hypot(ax, ay) * Math.hypot(bx, by) || 1;
    const turn = Math.abs(ax * by - ay * bx) / denom;
    if (turn >= minTurn) kept.push(cur);
  }
  return kept.length >= 3 ? kept : [...polygon];
}

function shrinkTowardCenter(polygon: readonly Point2[], margin: number): Point2[] | null {
  const poly = ensureCcw(polygon);
  const cx = poly.reduce((sum, point) => sum + point.x, 0) / poly.length;
  const cy = poly.reduce((sum, point) => sum + point.y, 0) / poly.length;
  let minRadius = Infinity;
  for (const point of poly) minRadius = Math.min(minRadius, Math.hypot(point.x - cx, point.y - cy));
  if (!(minRadius > margin + 0.5)) return null;
  const scale = (minRadius - margin) / minRadius;
  return poly.map((point) => ({
    x: cx + (point.x - cx) * scale,
    y: cy + (point.y - cy) * scale,
  }));
}

/** Convex safe area inset by margin. Falls back to a centroid shrink when a jagged hull will not offset cleanly. */
export function safeInset(outline: readonly Point2[], margin: number): Point2[] | null {
  const hull = simplifyHull(convexHull(outline));
  if (hull.length < 3) return null;
  return insetConvex(hull, margin) ?? shrinkTowardCenter(hull, margin);
}

function insideHalf(point: Point2, a: Point2, b: Point2): boolean {
  return cross(a, b, point) >= -1e-6;
}

/** Clip a segment to a convex polygon. Returns null when nothing remains inside. */
export function clipSegmentToConvex(start: Point2, end: Point2, polygon: readonly Point2[]): [Point2, Point2] | null {
  if (polygon.length < 3) return null;
  const poly = ensureCcw(polygon);
  let a = { ...start };
  let b = { ...end };
  for (let i = 0; i < poly.length; i++) {
    const edgeA = poly[i]!;
    const edgeB = poly[(i + 1) % poly.length]!;
    const aIn = insideHalf(a, edgeA, edgeB);
    const bIn = insideHalf(b, edgeA, edgeB);
    if (aIn && bIn) continue;
    if (!aIn && !bIn) return null;
    const hit = intersect(a, b, edgeA, edgeB);
    if (!hit) return null;
    if (!aIn) a = hit;
    else b = hit;
  }
  if (Math.hypot(b.x - a.x, b.y - a.y) < 0.05) return null;
  return [a, b];
}

function axis(command: string, letter: string): number | null {
  const match = command.match(new RegExp(`${letter}(-?\\d*\\.?\\d+)`, "i"));
  return match ? Number(match[1]) : null;
}

function laserState(command: string, on: boolean): boolean {
  const upper = command.trim().toUpperCase();
  if (/^M5\b/.test(upper) || /^M1601\s+S-/.test(upper) || /^M1601\s+S0\b/.test(upper)) return false;
  const huenit = upper.match(/^M1601\s+S(-?\d+(?:\.\d+)?)/);
  if (huenit) return Number(huenit[1]) > 0;
  if (/^M3\b/.test(upper) || /^M4\b/.test(upper)) return true;
  return on;
}

function fmt(value: number): string {
  return value.toFixed(2);
}

/**
 * Keep laser-on moves inside the workpiece outline minus margin.
 * Travels stay as they are. A burn that leaves the safe area turns the laser off at the boundary.
 */
export function clipLaserGcode(gcode: string, outline: readonly Point2[], marginMm: number): string {
  const safe = safeInset(outline, Math.max(0, marginMm));
  if (!safe) return ["; Workpiece margin leaves no safe burn area", "M1601 S0", "M1601 S-2"].join("\n") + "\n";
  const lines = gcode.split(/\r?\n/);
  const out: string[] = ["; Clipped to the workpiece outline minus margin so the laser stays off the mat"];
  let x = 0;
  let y = 0;
  let known = false;
  let laserOn = false;
  let laserOnCommand = "M1601 S0";
  for (const raw of lines) {
    const command = raw.replace(/;.*$/, "").trim();
    if (!command) {
      out.push(raw);
      continue;
    }
    const nextOn = laserState(command, laserOn);
    if (nextOn && !laserOn) laserOnCommand = command;
    const motion = /^(G0|G00|G1|G01)\b/i.test(command);
    if (!motion) {
      laserOn = nextOn;
      out.push(raw);
      continue;
    }
    const nx = axis(command, "X") ?? x;
    const ny = axis(command, "Y") ?? y;
    const rapid = /^G0/i.test(command);
    if (!known || rapid || !laserOn) {
      out.push(raw);
      x = nx;
      y = ny;
      known = true;
      laserOn = nextOn;
      continue;
    }
    const clipped = clipSegmentToConvex({ x, y }, { x: nx, y: ny }, safe);
    const feed = axis(command, "F");
    const feedText = feed != null ? ` F${fmt(feed)}` : "";
    if (!clipped) {
      out.push("M1601 S0");
      out.push(`G0 X${fmt(nx)} Y${fmt(ny)}${feedText}`);
      out.push(laserOnCommand);
    } else {
      const [enter, leave] = clipped;
      if (Math.hypot(enter.x - x, enter.y - y) > 0.05) {
        out.push("M1601 S0");
        out.push(`G0 X${fmt(enter.x)} Y${fmt(enter.y)}${feedText}`);
        out.push(laserOnCommand);
      }
      out.push(`G1 X${fmt(leave.x)} Y${fmt(leave.y)}${feedText}`);
      if (Math.hypot(leave.x - nx, leave.y - ny) > 0.05) {
        out.push("M1601 S0");
        out.push(`G0 X${fmt(nx)} Y${fmt(ny)}${feedText}`);
        out.push(laserOnCommand);
      }
    }
    x = nx;
    y = ny;
    laserOn = nextOn;
  }
  return out.join("\n") + "\n";
}
