export interface Point2 {
  x: number;
  y: number;
}

export interface DetectedBorder {
  points: Point2[];
  area: number;
}

function grayAt(data: Uint8ClampedArray, width: number, x: number, y: number): number {
  const i = (y * width + x) * 4;
  return 0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!;
}

/** Largest dark or high-contrast blob, returned as a simplified outline in pixel coordinates. */
export function detectWorkpieceBorder(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): DetectedBorder | null {
  if (width < 8 || height < 8) return null;
  const gray = new Float32Array(width * height);
  let sum = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const value = grayAt(data, width, x, y);
      gray[y * width + x] = value;
      sum += value;
    }
  }
  const mean = sum / (width * height);
  const mask = new Uint8Array(width * height);
  for (let i = 0; i < gray.length; i++) {
    mask[i] = gray[i]! < mean - 12 ? 1 : 0;
  }

  const seen = new Uint8Array(width * height);
  let best: number[] | null = null;
  const stack: number[] = [];

  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || seen[start]) continue;
    const cells: number[] = [];
    stack.push(start);
    seen[start] = 1;
    while (stack.length) {
      const index = stack.pop()!;
      cells.push(index);
      const x = index % width;
      const y = (index / width) | 0;
      const neighbors = [index - 1, index + 1, index - width, index + width];
      for (const next of neighbors) {
        if (next < 0 || next >= mask.length || seen[next] || !mask[next]) continue;
        const nx = next % width;
        const ny = (next / width) | 0;
        if (Math.abs(nx - x) + Math.abs(ny - y) !== 1) continue;
        seen[next] = 1;
        stack.push(next);
      }
    }
    if (!best || cells.length > best.length) best = cells;
  }

  if (!best || best.length < 40) return null;

  const inBlob = new Uint8Array(width * height);
  for (const index of best) inBlob[index] = 1;

  let startX = -1;
  let startY = -1;
  outer: for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      if (inBlob[y * width + x]) {
        startX = x;
        startY = y;
        break outer;
      }
    }
  }
  if (startX < 0) return null;

  const dirs = [
    [1, 0],
    [1, 1],
    [0, 1],
    [-1, 1],
    [-1, 0],
    [-1, -1],
    [0, -1],
    [1, -1],
  ];
  const outline: Point2[] = [];
  let x = startX;
  let y = startY;
  let dir = 0;
  for (let step = 0; step < width * height; step++) {
    outline.push({ x, y });
    let found = false;
    for (let k = 0; k < 8; k++) {
      const nd = (dir + 6 + k) % 8;
      const nx = x + dirs[nd]![0]!;
      const ny = y + dirs[nd]![1]!;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      if (!inBlob[ny * width + nx]) continue;
      x = nx;
      y = ny;
      dir = nd;
      found = true;
      break;
    }
    if (!found) break;
    if (x === startX && y === startY && outline.length > 8) break;
  }

  const simplified = simplify(outline, 2.2);
  if (simplified.length < 3) return null;
  return { points: simplified, area: best.length };
}

function simplify(points: Point2[], tolerance: number): Point2[] {
  if (points.length < 3) return points;
  const out: Point2[] = [points[0]!];
  for (let i = 1; i < points.length - 1; i++) {
    const prev = out[out.length - 1]!;
    const point = points[i]!;
    if (Math.hypot(point.x - prev.x, point.y - prev.y) >= tolerance) out.push(point);
  }
  out.push(points[points.length - 1]!);
  return out;
}

export function polygonBounds(points: readonly Point2[]): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  cx: number;
  cy: number;
} {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const point of points) {
    minX = Math.min(minX, point.x);
    minY = Math.min(minY, point.y);
    maxX = Math.max(maxX, point.x);
    maxY = Math.max(maxY, point.y);
  }
  return { minX, minY, maxX, maxY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
}

/** Principal-axis angle of a point set, in radians. */
export function principalAngle(points: readonly Point2[]): number {
  if (points.length < 2) return 0;
  let mx = 0;
  let my = 0;
  for (const point of points) {
    mx += point.x;
    my += point.y;
  }
  mx /= points.length;
  my /= points.length;
  let xx = 0;
  let yy = 0;
  let xy = 0;
  for (const point of points) {
    const dx = point.x - mx;
    const dy = point.y - my;
    xx += dx * dx;
    yy += dy * dy;
    xy += dx * dy;
  }
  return 0.5 * Math.atan2(2 * xy, xx - yy);
}
