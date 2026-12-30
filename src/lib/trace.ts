import type { Polyline } from "./image-gcode";

/** Threshold an image and return outline polylines of dark regions. */
export function traceOutline(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  threshold = 140,
  contrast = 0,
): Polyline[] {
  const ink = new Uint8Array(width * height);
  const amount = Math.max(-100, Math.min(100, contrast));
  const factor = amount ? (259 * (amount + 255)) / (255 * (259 - amount)) : 1;
  for (let i = 0; i < width * height; i++) {
    const o = i * 4;
    const alpha = pixels[o + 3]! / 255;
    let value = (0.299 * pixels[o]! + 0.587 * pixels[o + 1]! + 0.114 * pixels[o + 2]!) * alpha + 255 * (1 - alpha);
    if (amount) value = Math.max(0, Math.min(255, factor * (value - 128) + 128));
    ink[i] = value < threshold ? 1 : 0;
  }
  const seen = new Uint8Array(width * height);
  const lines: Polyline[] = [];
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      if (!ink[i] || seen[i]) continue;
      const edge = !ink[i - 1] || !ink[i + 1] || !ink[i - width] || !ink[i + width];
      if (!edge) continue;
      const points = traceEdge(ink, seen, width, height, x, y);
      if (points.length >= 3) lines.push({ points });
    }
  }
  return lines;
}

function traceEdge(
  ink: Uint8Array,
  seen: Uint8Array,
  width: number,
  height: number,
  startX: number,
  startY: number,
): { x: number; y: number }[] {
  const points: { x: number; y: number }[] = [];
  let x = startX;
  let y = startY;
  for (let step = 0; step < width * height; step++) {
    const i = y * width + x;
    seen[i] = 1;
    points.push({ x, y });
    let found = false;
    for (const [dx, dy] of [
      [1, 0],
      [1, 1],
      [0, 1],
      [-1, 1],
      [-1, 0],
      [-1, -1],
      [0, -1],
      [1, -1],
    ]) {
      const nx = x + dx!;
      const ny = y + dy!;
      if (nx < 1 || ny < 1 || nx >= width - 1 || ny >= height - 1) continue;
      const ni = ny * width + nx;
      if (!ink[ni] || seen[ni]) continue;
      const edge = !ink[ni - 1] || !ink[ni + 1] || !ink[ni - width] || !ink[ni + width];
      if (!edge) continue;
      x = nx;
      y = ny;
      found = true;
      break;
    }
    if (!found) break;
  }
  if (points[0]) points.push({ ...points[0] });
  return simplify(points, 1.4);
}

function simplify(points: { x: number; y: number }[], tolerance: number): { x: number; y: number }[] {
  if (points.length < 3) return points;
  const out = [points[0]!];
  for (let i = 1; i < points.length; i++) {
    const prev = out[out.length - 1]!;
    const point = points[i]!;
    if (Math.hypot(point.x - prev.x, point.y - prev.y) >= tolerance) out.push(point);
  }
  return out;
}
