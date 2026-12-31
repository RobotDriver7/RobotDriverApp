import type { Polyline } from "./image-gcode";

export interface TraceOptions {
  threshold?: number;
  contrast?: number;
  /** Drop ink blobs smaller than this many pixels. */
  despecklePx?: number;
  /** Drop strokes shorter than this many pixels. */
  minSegmentPx?: number;
  /** Douglas-Peucker tolerance in pixels. */
  simplifyPx?: number;
}

function grayPlane(pixels: Uint8ClampedArray, width: number, height: number, contrast: number): Float32Array {
  const gray = new Float32Array(width * height);
  const amount = Math.max(-100, Math.min(100, contrast));
  const factor = amount ? (259 * (amount + 255)) / (255 * (259 - amount)) : 1;
  for (let i = 0; i < width * height; i++) {
    const o = i * 4;
    const alpha = pixels[o + 3]! / 255;
    let value = (0.299 * pixels[o]! + 0.587 * pixels[o + 1]! + 0.114 * pixels[o + 2]!) * alpha + 255 * (1 - alpha);
    if (amount) value = Math.max(0, Math.min(255, factor * (value - 128) + 128));
    gray[i] = value;
  }
  return gray;
}

function blur(gray: Float32Array, width: number, height: number): Float32Array {
  const out = new Float32Array(gray.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0;
      let count = 0;
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const nx = x + ox;
          const ny = y + oy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          sum += gray[ny * width + nx]!;
          count += 1;
        }
      }
      out[y * width + x] = sum / count;
    }
  }
  return out;
}

function despeckle(ink: Uint8Array, width: number, height: number, minPixels: number): void {
  if (minPixels <= 1) return;
  const seen = new Uint8Array(ink.length);
  const stack: number[] = [];
  for (let start = 0; start < ink.length; start++) {
    if (!ink[start] || seen[start]) continue;
    stack.length = 0;
    stack.push(start);
    seen[start] = 1;
    const blob: number[] = [];
    while (stack.length) {
      const i = stack.pop()!;
      blob.push(i);
      const x = i % width;
      const y = (i / width) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const ni = ny * width + nx;
        if (!ink[ni] || seen[ni]) continue;
        seen[ni] = 1;
        stack.push(ni);
      }
    }
    if (blob.length < minPixels) for (const i of blob) ink[i] = 0;
  }
}

function pathLength(points: { x: number; y: number }[]): number {
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    length += Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.y - points[i - 1]!.y);
  }
  return length;
}

function douglasPeucker(points: { x: number; y: number }[], tolerance: number): { x: number; y: number }[] {
  if (points.length < 3) return points;
  const first = points[0]!;
  const last = points[points.length - 1]!;
  let maxDist = 0;
  let index = 0;
  const dx = last.x - first.x;
  const dy = last.y - first.y;
  const denom = Math.hypot(dx, dy) || 1;
  for (let i = 1; i < points.length - 1; i++) {
    const point = points[i]!;
    const dist = Math.abs(dy * point.x - dx * point.y + last.x * first.y - last.y * first.x) / denom;
    if (dist > maxDist) {
      maxDist = dist;
      index = i;
    }
  }
  if (maxDist <= tolerance) return [first, last];
  const left = douglasPeucker(points.slice(0, index + 1), tolerance);
  const right = douglasPeucker(points.slice(index), tolerance);
  return left.slice(0, -1).concat(right);
}

function finishLine(points: { x: number; y: number }[], simplifyPx: number, minSegmentPx: number): Polyline | null {
  if (points.length < 2) return null;
  const simplified = douglasPeucker(points, simplifyPx);
  if (simplified.length < 2 || pathLength(simplified) < minSegmentPx) return null;
  const closed = points.length > 3 && Math.hypot(points[0]!.x - points[points.length - 1]!.x, points[0]!.y - points[points.length - 1]!.y) <= 1.5;
  if (closed && (simplified[0]!.x !== simplified[simplified.length - 1]!.x || simplified[0]!.y !== simplified[simplified.length - 1]!.y)) {
    simplified.push({ ...simplified[0]! });
  }
  return { points: simplified };
}

function traceMask(
  ink: Uint8Array,
  width: number,
  height: number,
  simplifyPx: number,
  minSegmentPx: number,
): Polyline[] {
  const seen = new Uint8Array(width * height);
  const lines: Polyline[] = [];
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      if (!ink[i] || seen[i]) continue;
      const edge = !ink[i - 1] || !ink[i + 1] || !ink[i - width] || !ink[i + width];
      if (!edge) continue;
      const points = walk(ink, seen, width, height, x, y);
      const line = finishLine(points, simplifyPx, minSegmentPx);
      if (line) lines.push(line);
      else for (const point of points) seen[point.y * width + point.x] = 0;
    }
  }
  return lines;
}

function walk(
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
    for (const [dx, dy] of [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]] as const) {
      const nx = x + dx;
      const ny = y + dy;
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
  return points;
}

/** Threshold an image and return cleaned outline polylines of dark regions. */
export function traceOutline(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  threshold = 140,
  contrast = 0,
  options: TraceOptions = {},
): Polyline[] {
  const gray = grayPlane(pixels, width, height, options.contrast ?? contrast);
  const ink = new Uint8Array(width * height);
  const cut = options.threshold ?? threshold;
  for (let i = 0; i < gray.length; i++) ink[i] = gray[i]! < cut ? 1 : 0;
  despeckle(ink, width, height, options.despecklePx ?? 12);
  const smoothed = blur(Float32Array.from(ink, (value) => value * 255), width, height);
  for (let i = 0; i < ink.length; i++) ink[i] = smoothed[i]! >= 128 ? 1 : 0;
  return traceMask(ink, width, height, options.simplifyPx ?? 1.6, options.minSegmentPx ?? 8);
}

/** Edge strokes for a photo, cleaned into vector lines. */
export function traceSketch(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  threshold = 140,
  contrast = 0,
  options: TraceOptions = {},
): Polyline[] {
  const gray = blur(grayPlane(pixels, width, height, options.contrast ?? contrast), width, height);
  const ink = new Uint8Array(width * height);
  const cut = Math.max(18, (options.threshold ?? threshold) * 0.28);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const gx =
        -gray[(y - 1) * width + (x - 1)]! + gray[(y - 1) * width + (x + 1)]!
        - 2 * gray[y * width + (x - 1)]! + 2 * gray[y * width + (x + 1)]!
        - gray[(y + 1) * width + (x - 1)]! + gray[(y + 1) * width + (x + 1)]!;
      const gy =
        -gray[(y - 1) * width + (x - 1)]! - 2 * gray[(y - 1) * width + x]! - gray[(y - 1) * width + (x + 1)]!
        + gray[(y + 1) * width + (x - 1)]! + 2 * gray[(y + 1) * width + x]! + gray[(y + 1) * width + (x + 1)]!;
      ink[y * width + x] = Math.hypot(gx, gy) > cut ? 1 : 0;
    }
  }
  despeckle(ink, width, height, options.despecklePx ?? 8);
  return traceMask(ink, width, height, options.simplifyPx ?? 1.4, options.minSegmentPx ?? 10);
}
