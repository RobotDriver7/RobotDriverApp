import { applyHomography, fitHomography, invertHomography, type Homography } from "./calibration";
import type { Point2 } from "./contour";
import { detectWorkpieceShape, type ShapeDetection } from "./shape";
import {
  MAT_HEIGHT_IN,
  MAT_HEIGHT_MM,
  MAT_INCH_MM,
  MAT_WIDTH_IN,
  MAT_WIDTH_MM,
  type RgbaImage,
} from "./mat-synth";

export interface MatDetection {
  confidence: number;
  orientationCertain: boolean;
  /** Outer ruler corners in image pixels, ordered (0,0), (8,0), (8,6), (0,6). */
  cornersPx: Point2[];
  /** Pixel to mat millimetres. */
  homography: Homography;
  gridLinesPx: { a: Point2; b: Point2 }[];
  angleLinesPx: { a: Point2; b: Point2 }[];
  houghFamilies: number;
  message: string;
}

export interface WorkpieceOnMat {
  shape: ShapeDetection;
  outlinePx: Point2[];
  outlineMatMm: Point2[];
  centerMatMm: Point2;
  widthMm: number;
  heightMm: number;
  angleDeg: number;
  confidence: number;
  label: string;
}

interface Blob {
  mask: Uint8Array;
  cells: number[];
}

function rgbaAt(image: RgbaImage, x: number, y: number): [number, number, number] {
  const i = (y * image.width + x) * 4;
  return [image.data[i]!, image.data[i + 1]!, image.data[i + 2]!];
}

function luma(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

function saturation(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max === 0 ? 0 : (max - min) / max;
}

export function isMatGreen(r: number, g: number, b: number): boolean {
  return g > r + 10 && g > b + 6 && g > 48 && saturation(r, g, b) > 0.12;
}

function isBrightMark(r: number, g: number, b: number): boolean {
  return luma(r, g, b) > 168 && saturation(r, g, b) < 0.28;
}

function largestBlob(mask: Uint8Array, width: number, height: number): Blob | null {
  const seen = new Uint8Array(mask.length);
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
      const next = [index - 1, index + 1, index - width, index + width];
      const ok = [x > 0, x < width - 1, y > 0, y < height - 1];
      for (let k = 0; k < 4; k++) {
        const n = next[k]!;
        if (!ok[k] || seen[n] || !mask[n]) continue;
        seen[n] = 1;
        stack.push(n);
      }
    }
    if (!best || cells.length > best.length) best = cells;
  }
  if (!best || best.length < 80) return null;
  return { mask, cells: best };
}

function cross(o: Point2, a: Point2, b: Point2): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

function convexHull(points: Point2[]): Point2[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  if (sorted.length <= 2) return sorted;
  const lower: Point2[] = [];
  for (const point of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, point) <= 0) lower.pop();
    lower.push(point);
  }
  const upper: Point2[] = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const point = sorted[i]!;
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, point) <= 0) upper.pop();
    upper.push(point);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

function quadFromHull(hull: Point2[]): Point2[] | null {
  if (hull.length < 4) return null;
  const ring = [...hull];
  while (ring.length > 4) {
    let drop = 0;
    let smallest = Infinity;
    for (let i = 0; i < ring.length; i++) {
      const prev = ring[(i + ring.length - 1) % ring.length]!;
      const cur = ring[i]!;
      const next = ring[(i + 1) % ring.length]!;
      const area = Math.abs(cross(prev, cur, next));
      if (area < smallest) {
        smallest = area;
        drop = i;
      }
    }
    ring.splice(drop, 1);
  }
  return ring;
}

function orderCycle(corners: Point2[]): Point2[] {
  const cx = corners.reduce((sum, point) => sum + point.x, 0) / corners.length;
  const cy = corners.reduce((sum, point) => sum + point.y, 0) / corners.length;
  return [...corners].sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
}

function matMask(image: RgbaImage): Uint8Array {
  const mask = new Uint8Array(image.width * image.height);
  const green = new Uint8Array(mask.length);
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      const [r, g, b] = rgbaAt(image, x, y);
      if (isMatGreen(r, g, b)) green[y * image.width + x] = 1;
    }
  }
  for (let y = 1; y < image.height - 1; y++) {
    for (let x = 1; x < image.width - 1; x++) {
      const index = y * image.width + x;
      const [r, g, b] = rgbaAt(image, x, y);
      if (green[index]) {
        mask[index] = 1;
        continue;
      }
      if (!isBrightMark(r, g, b)) continue;
      let near = false;
      for (let dy = -3; dy <= 3 && !near; dy++) {
        for (let dx = -3; dx <= 3; dx++) {
          if (green[(y + dy) * image.width + (x + dx)]) {
            near = true;
            break;
          }
        }
      }
      if (near) mask[index] = 1;
    }
  }
  return mask;
}

function sampleBright(image: RgbaImage, pixel: Point2, radius = 2): number {
  const x = Math.round(pixel.x);
  const y = Math.round(pixel.y);
  if (x < radius || y < radius || x >= image.width - radius || y >= image.height - radius) return 0;
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const [r, g, b] = rgbaAt(image, x + dx, y + dy);
      if (isBrightMark(r, g, b)) return 1;
    }
  }
  return 0;
}

function fitEdge(points: Point2[]): { a: Point2; b: Point2 } | null {
  if (points.length < 6) return null;
  const cx = points.reduce((sum, point) => sum + point.x, 0) / points.length;
  const cy = points.reduce((sum, point) => sum + point.y, 0) / points.length;
  let xx = 0;
  let xy = 0;
  let yy = 0;
  for (const point of points) {
    const dx = point.x - cx;
    const dy = point.y - cy;
    xx += dx * dx;
    xy += dx * dy;
    yy += dy * dy;
  }
  const angle = 0.5 * Math.atan2(2 * xy, xx - yy);
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  return { a: { x: cx - dx * 40, y: cy - dy * 40 }, b: { x: cx + dx * 40, y: cy + dy * 40 } };
}

function lineHit(a: Point2, b: Point2, c: Point2, d: Point2): Point2 | null {
  const den = (a.x - b.x) * (c.y - d.y) - (a.y - b.y) * (c.x - d.x);
  if (Math.abs(den) < 1e-6) return null;
  const t = ((a.x - c.x) * (c.y - d.y) - (a.y - c.y) * (c.x - d.x)) / den;
  return { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) };
}

/** Snap a coarse quad to the outer ruler edges. */
function refineQuad(boundary: Point2[], quad: Point2[]): Point2[] {
  const edges: { a: Point2; b: Point2 }[] = [];
  for (let i = 0; i < 4; i++) {
    const a = quad[i]!;
    const b = quad[(i + 1) % 4]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const near = boundary.filter((point) => {
      const t = ((point.x - a.x) * dx + (point.y - a.y) * dy) / (len * len);
      if (t < 0.08 || t > 0.92) return false;
      const dist = Math.abs((point.x - a.x) * dy - (point.y - a.y) * dx) / len;
      return dist < 8;
    });
    edges.push(fitEdge(near) ?? { a, b });
  }
  const corners: Point2[] = [];
  for (let i = 0; i < 4; i++) {
    const prev = edges[(i + 3) % 4]!;
    const cur = edges[i]!;
    corners.push(lineHit(prev.a, prev.b, cur.a, cur.b) ?? quad[i]!);
  }
  return corners;
}

function lineScore(image: RgbaImage, matToPixel: Homography, ax: number, ay: number, bx: number, by: number, steps: number): number {
  let hit = 0;
  let total = 0;
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const pixel = applyHomography(matToPixel, { x: ax + (bx - ax) * t, y: ay + (by - ay) * t });
    if (!pixel) continue;
    total += 1;
    hit += sampleBright(image, pixel);
  }
  return total ? hit / total : 0;
}

function orientationScore(
  image: RgbaImage,
  pixelToMat: Homography,
  widthMm: number,
  heightMm: number,
): { grid: number; angles: number; score: number } {
  const matToPixel = invertHomography(pixelToMat);
  if (!matToPixel) return { grid: 0, angles: 0, score: 0 };
  let grid = 0;
  let gridCount = 0;
  const xLines = Math.round(widthMm / MAT_INCH_MM);
  const yLines = Math.round(heightMm / MAT_INCH_MM);
  for (let i = 0; i <= xLines; i++) {
    grid += lineScore(image, matToPixel, i * MAT_INCH_MM, 2, i * MAT_INCH_MM, heightMm - 2, 28);
    gridCount += 1;
  }
  for (let j = 0; j <= yLines; j++) {
    grid += lineScore(image, matToPixel, 2, j * MAT_INCH_MM, widthMm - 2, j * MAT_INCH_MM, 28);
    gridCount += 1;
  }
  grid = gridCount ? grid / gridCount : 0;
  let angles = 0;
  const origin = { x: MAT_INCH_MM, y: MAT_INCH_MM };
  const rayScore = (deg: number): number => {
    const rad = (deg * Math.PI) / 180;
    let hit = 0;
    let total = 0;
    for (let step = 1; step <= 16; step++) {
      const dist = 8 + step * 2.2;
      const x = origin.x + Math.cos(rad) * dist;
      const y = origin.y + Math.sin(rad) * dist;
      if (x < 2 || y < 2 || x > widthMm - 2 || y > heightMm - 2) continue;
      const pixel = applyHomography(matToPixel, { x, y });
      if (!pixel) continue;
      const ix = Math.round(pixel.x);
      const iy = Math.round(pixel.y);
      if (ix < 0 || iy < 0 || ix >= image.width || iy >= image.height) continue;
      const [r, g, b] = rgbaAt(image, ix, iy);
      const bright = sampleBright(image, pixel, 2);
      // A workpiece can cover part of the angle marks. Score only the marks still visible on the mat.
      if (!bright && !isMatGreen(r, g, b)) continue;
      total += 1;
      hit += bright;
    }
    return total >= 4 ? hit / total : 0;
  };
  for (const deg of [30, 45, 60]) angles += rayScore(deg);
  angles /= 3;
  const decoy = (rayScore(12) + rayScore(78)) / 2;
  const angleScore = Math.max(0, angles - decoy * 0.55);
  return { grid, angles: angleScore, score: grid * 0.62 + angleScore * 0.38 };
}

function houghFamilies(image: RgbaImage, mask: Uint8Array): number {
  const width = image.width;
  const height = image.height;
  const diag = Math.hypot(width, height);
  const rhoBins = Math.ceil(diag);
  const votes = new Uint16Array(180 * rhoBins * 2);
  const edges: Point2[] = [];
  for (let y = 1; y < height - 1; y += 2) {
    for (let x = 1; x < width - 1; x += 2) {
      if (!mask[y * width + x]) continue;
      const [r, g, b] = rgbaAt(image, x, y);
      if (isBrightMark(r, g, b)) edges.push({ x, y });
    }
  }
  for (const edge of edges) {
    for (let theta = 0; theta < 180; theta += 2) {
      const rad = (theta * Math.PI) / 180;
      const rho = edge.x * Math.cos(rad) + edge.y * Math.sin(rad);
      const bin = Math.round(rho + diag);
      if (bin < 0 || bin >= rhoBins * 2) continue;
      votes[theta * rhoBins * 2 + bin] = (votes[theta * rhoBins * 2 + bin] ?? 0) + 1;
    }
  }
  const peaks: { theta: number; votes: number }[] = [];
  const minVotes = Math.max(12, edges.length * 0.01);
  for (let theta = 0; theta < 180; theta += 2) {
    for (let bin = 2; bin < rhoBins * 2 - 2; bin++) {
      const value = votes[theta * rhoBins * 2 + bin]!;
      if (value < minVotes) continue;
      if (value < votes[theta * rhoBins * 2 + bin - 1]! || value < votes[theta * rhoBins * 2 + bin + 1]!) continue;
      peaks.push({ theta, votes: value });
    }
  }
  peaks.sort((a, b) => b.votes - a.votes);
  const kept = peaks.slice(0, 40);
  if (kept.length < 4) return 0;
  const hist = new Array<number>(18).fill(0);
  for (const peak of kept) {
    const slot = Math.round(peak.theta / 10) % 18;
    hist[slot] = (hist[slot] ?? 0) + peak.votes;
  }
  const ranked = hist
    .map((value, index) => ({ value, index }))
    .sort((a, b) => b.value - a.value);
  const first = ranked[0]!;
  const second = ranked.find((item) => {
    const delta = Math.min(Math.abs(item.index - first.index), 18 - Math.abs(item.index - first.index));
    return delta >= 6;
  });
  if (!second || second.value < first.value * 0.25) return 1;
  return 2;
}

function overlayLines(pixelToMat: Homography): { gridLinesPx: { a: Point2; b: Point2 }[]; angleLinesPx: { a: Point2; b: Point2 }[] } {
  const matToPixel = invertHomography(pixelToMat);
  const gridLinesPx: { a: Point2; b: Point2 }[] = [];
  const angleLinesPx: { a: Point2; b: Point2 }[] = [];
  if (!matToPixel) return { gridLinesPx, angleLinesPx };
  for (let i = 0; i <= MAT_WIDTH_IN; i++) {
    const a = applyHomography(matToPixel, { x: i * MAT_INCH_MM, y: 0 });
    const b = applyHomography(matToPixel, { x: i * MAT_INCH_MM, y: MAT_HEIGHT_MM });
    if (a && b) gridLinesPx.push({ a, b });
  }
  for (let j = 0; j <= MAT_HEIGHT_IN; j++) {
    const a = applyHomography(matToPixel, { x: 0, y: j * MAT_INCH_MM });
    const b = applyHomography(matToPixel, { x: MAT_WIDTH_MM, y: j * MAT_INCH_MM });
    if (a && b) gridLinesPx.push({ a, b });
  }
  const origin = { x: MAT_INCH_MM, y: MAT_INCH_MM };
  for (const deg of [30, 45, 60]) {
    const rad = (deg * Math.PI) / 180;
    const a = applyHomography(matToPixel, origin);
    const b = applyHomography(matToPixel, {
      x: origin.x + Math.cos(rad) * 90,
      y: origin.y + Math.sin(rad) * 90,
    });
    if (a && b) angleLinesPx.push({ a, b });
  }
  return { gridLinesPx, angleLinesPx };
}

function homographyFromCorners(corners: Point2[], widthMm: number, heightMm: number): Homography | null {
  return fitHomography([
    { pixel: corners[0]!, arm: { x: 0, y: 0 } },
    { pixel: corners[1]!, arm: { x: widthMm, y: 0 } },
    { pixel: corners[2]!, arm: { x: widthMm, y: heightMm } },
    { pixel: corners[3]!, arm: { x: 0, y: heightMm } },
  ]);
}

/** Detect the green mat, its white ruler corners, and a pixel-to-millimetre homography. */
export function detectMat(image: RgbaImage): MatDetection | null {
  if (image.width < 32 || image.height < 32) return null;
  const raw = matMask(image);
  const blob = largestBlob(raw, image.width, image.height);
  if (!blob) return null;
  const coverage = blob.cells.length / (image.width * image.height);
  if (coverage < 0.08 || coverage > 0.96) return null;
  const boundary: Point2[] = [];
  const inside = new Uint8Array(raw.length);
  for (const index of blob.cells) inside[index] = 1;
  for (const index of blob.cells) {
    const x = index % image.width;
    const y = (index / image.width) | 0;
    if (x % 2 || y % 2) continue;
    const edge =
      x === 0 ||
      y === 0 ||
      x === image.width - 1 ||
      y === image.height - 1 ||
      !inside[index - 1] ||
      !inside[index + 1] ||
      !inside[index - image.width] ||
      !inside[index + image.width];
    if (edge) boundary.push({ x, y });
  }
  const hull = convexHull(boundary);
  const coarse = quadFromHull(hull);
  if (!coarse) return null;
  const quad = refineQuad(boundary, orderCycle(coarse));
  const cycle = orderCycle(quad);
  const families = houghFamilies(image, inside);

  let best: {
    corners: Point2[];
    homography: Homography;
    score: number;
    grid: number;
    angles: number;
    widthMm: number;
    heightMm: number;
  } | null = null;
  let secondScore = 0;
  let bestOrigin: Point2 | null = null;

  for (const swap of [false, true]) {
    const widthMm = swap ? MAT_HEIGHT_MM : MAT_WIDTH_MM;
    const heightMm = swap ? MAT_WIDTH_MM : MAT_HEIGHT_MM;
    for (let rot = 0; rot < 4; rot++) {
      for (const reverse of [false, true]) {
        const corners = [0, 1, 2, 3].map((step) => {
          const index = reverse ? (rot - step + 4) % 4 : (rot + step) % 4;
          return cycle[index]!;
        });
        const homography = homographyFromCorners(corners, widthMm, heightMm);
        if (!homography) continue;
        const scored = orientationScore(image, homography, widthMm, heightMm);
        const origin = corners[0]!;
        const sameOrigin = bestOrigin && Math.hypot(origin.x - bestOrigin.x, origin.y - bestOrigin.y) < 6;
        if (!best || scored.score > best.score + 1e-6) {
          if (best && !sameOrigin) secondScore = Math.max(secondScore, best.score);
          best = { corners, homography, score: scored.score, grid: scored.grid, angles: scored.angles, widthMm, heightMm };
          bestOrigin = origin;
        } else if (!sameOrigin) {
          secondScore = Math.max(secondScore, scored.score);
        }
      }
    }
  }
  if (!best) return null;
  if (best.widthMm !== MAT_WIDTH_MM || best.heightMm !== MAT_HEIGHT_MM) {
    return {
      confidence: Math.min(0.45, best.score),
      orientationCertain: false,
      cornersPx: best.corners,
      homography: best.homography,
      ...overlayLines(best.homography),
      houghFamilies: families,
      message: "The long side of the mat was not the 8 inch edge. Turn the mat so the numbered 1–8 edge is the long side, then snap again.",
    };
  }
  const orientationCertain = best.angles > 0.22 && best.score - secondScore > 0.03;
  const confidence = Math.max(
    0,
    Math.min(1, best.grid * 0.55 + best.angles * 0.25 + (families === 2 ? 0.12 : 0) + Math.min(0.08, coverage)),
  );
  const message = orientationCertain
    ? `Mat found, confidence ${(confidence * 100).toFixed(0)}%. Origin is the ruler corner beside the 30/45/60° lines.`
    : "Mat grid found, but the 30/45/60° lines at (1,1) were not clear enough to name the origin. Uncover that corner and snap again.";
  return {
    confidence: orientationCertain ? confidence : Math.min(confidence, 0.5),
    orientationCertain,
    cornersPx: best.corners,
    homography: best.homography,
    ...overlayLines(best.homography),
    houghFamilies: families,
    message,
  };
}

function greenNearby(image: RgbaImage, x: number, y: number, radius: number): boolean {
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const xx = x + dx;
      const yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= image.width || yy >= image.height) continue;
      const [r, g, b] = rgbaAt(image, xx, yy);
      if (isMatGreen(r, g, b)) return true;
    }
  }
  return false;
}

function insideQuad(point: Point2, corners: readonly Point2[]): boolean {
  let sign = 0;
  for (let i = 0; i < corners.length; i++) {
    const a = corners[i]!;
    const b = corners[(i + 1) % corners.length]!;
    const c = cross(a, b, point);
    if (Math.abs(c) < 1e-6) continue;
    const next = c > 0 ? 1 : -1;
    if (!sign) sign = next;
    else if (sign !== next) return false;
  }
  return true;
}

function foldAngle(angleDeg: number, period: number): number {
  let angle = angleDeg % period;
  if (angle > period / 2) angle -= period;
  if (angle <= -period / 2) angle += period;
  return angle;
}

function orientedSize(points: readonly Point2[]): { width: number; height: number; angleDeg: number; cx: number; cy: number } {
  const cx = points.reduce((sum, point) => sum + point.x, 0) / points.length;
  const cy = points.reduce((sum, point) => sum + point.y, 0) / points.length;
  let bestArea = Infinity;
  let best = { width: 0, height: 0, angleDeg: 0, cx, cy };
  for (let deg = 0; deg < 90; deg += 1) {
    const rad = (deg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const point of points) {
      const dx = point.x - cx;
      const dy = point.y - cy;
      const x = dx * cos + dy * sin;
      const y = -dx * sin + dy * cos;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
    const width = maxX - minX;
    const height = maxY - minY;
    const area = width * height;
    if (area < bestArea) {
      bestArea = area;
      best = { width, height, angleDeg: deg, cx, cy };
    }
  }
  if (best.height > best.width) {
    return { width: best.height, height: best.width, angleDeg: best.angleDeg + 90, cx, cy };
  }
  return best;
}

function colorDistance(a: [number, number, number], b: [number, number, number]): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function matColor(image: RgbaImage, corners: readonly Point2[]): [number, number, number] {
  const samples: [number, number, number][] = [];
  for (let y = 2; y < image.height - 2; y += 3) {
    for (let x = 2; x < image.width - 2; x += 3) {
      if (!insideQuad({ x, y }, corners)) continue;
      const rgb = rgbaAt(image, x, y);
      if (isMatGreen(rgb[0], rgb[1], rgb[2])) samples.push(rgb);
    }
  }
  if (samples.length < 8) return [36, 132, 78];
  const channel = (index: 0 | 1 | 2) => {
    const values = samples.map((sample) => sample[index]).sort((a, b) => a - b);
    return values[Math.floor(values.length / 2)]!;
  };
  return [channel(0), channel(1), channel(2)];
}

function nearMatEdge(matMm: Point2, marginMm: number): boolean {
  return (
    matMm.x < marginMm ||
    matMm.y < marginMm ||
    matMm.x > MAT_WIDTH_MM - marginMm ||
    matMm.y > MAT_HEIGHT_MM - marginMm
  );
}

/** Thick non-mat region inside the ruler. The white ruler, ticks, and grid lines are dropped. */
export function workpieceMask(image: RgbaImage, mat: MatDetection): Uint8Array {
  const width = image.width;
  const height = image.height;
  const green = matColor(image, mat.cornersPx);
  const raw = new Uint8Array(width * height);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      if (!insideQuad({ x, y }, mat.cornersPx)) continue;
      const mapped = applyHomography(mat.homography, { x, y });
      if (!mapped) continue;
      const rgb = rgbaAt(image, x, y);
      const dist = colorDistance(rgb, green);
      const stillGreen = isMatGreen(rgb[0], rgb[1], rgb[2]) && dist < 58;
      if (stillGreen || dist <= 36) continue;
      const bright = isBrightMark(rgb[0], rgb[1], rgb[2]);
      // The white ruler and ticks sit on the outer edge. A dark or wood piece may sit there too.
      if (nearMatEdge(mapped, 7) && bright) continue;
      if (bright && greenNearby(image, x, y, 3)) continue;
      raw[y * width + x] = 1;
    }
  }
  const thick = new Uint8Array(raw.length);
  for (let y = 2; y < height - 2; y++) {
    for (let x = 2; x < width - 2; x++) {
      if (!raw[y * width + x]) continue;
      let neighbors = 0;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          if (raw[(y + dy) * width + (x + dx)]) neighbors += 1;
        }
      }
      if (neighbors >= 12) thick[y * width + x] = 1;
    }
  }
  return thick;
}

/** Segment the workpiece against the green mat and measure it in mat millimetres. */
export function detectWorkpieceOnMat(image: RgbaImage, mat: MatDetection): WorkpieceOnMat | null {
  const mask = workpieceMask(image, mat);
  const blob = largestBlob(mask, image.width, image.height);
  if (!blob || blob.cells.length < 40) return null;
  let minX = image.width;
  let minY = image.height;
  let maxX = 0;
  let maxY = 0;
  for (const index of blob.cells) {
    const x = index % image.width;
    const y = (index / image.width) | 0;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  if (maxX - minX > image.width * 0.82 && maxY - minY > image.height * 0.82) return null;
  const painted: RgbaImage = {
    width: image.width,
    height: image.height,
    data: new Uint8ClampedArray(image.data.length),
  };
  const inside = new Uint8Array(mask.length);
  for (const index of blob.cells) inside[index] = 1;
  for (let i = 0, p = 0; i < painted.data.length; i += 4, p++) {
    const work = inside[p] === 1;
    painted.data[i] = work ? 36 : 226;
    painted.data[i + 1] = work ? 32 : 226;
    painted.data[i + 2] = work ? 28 : 222;
    painted.data[i + 3] = 255;
  }
  const shape = detectWorkpieceShape(painted);
  if (!shape) return null;
  const outlineMatMm: Point2[] = [];
  for (const point of shape.outline) {
    const mapped = applyHomography(mat.homography, point);
    if (mapped) outlineMatMm.push(mapped);
  }
  if (outlineMatMm.length < 3) return null;
  const center = applyHomography(mat.homography, shape.centroid);
  if (!center) return null;
  const verticesMat = shape.vertices
    .map((point) => applyHomography(mat.homography, point))
    .filter((point): point is Point2 => point != null);
  const measured = measureMatShape(shape.kind, outlineMatMm, verticesMat, center);
  const widthMm = Math.max(0, measured.widthMm - 0.8);
  const heightMm = Math.max(0, measured.heightMm - 0.8);
  const widthIn = widthMm / MAT_INCH_MM;
  const heightIn = heightMm / MAT_INCH_MM;
  const shown = foldAngle(measured.angleDeg, measured.kind === "triangle" ? 180 : 90);
  const label = `${widthIn.toFixed(1)} x ${heightIn.toFixed(1)} in ${measured.kind}, rotated ${Math.round(shown)} degrees`;
  return {
    shape: { ...shape, kind: measured.kind, confidence: Math.max(shape.confidence, measured.confidence) },
    outlinePx: shape.outline,
    outlineMatMm,
    centerMatMm: center,
    widthMm,
    heightMm,
    angleDeg: shown,
    confidence: Math.max(shape.confidence, measured.confidence),
    label,
  };
}

function sideLengths(points: readonly Point2[]): number[] {
  return points.map((point, index) => {
    const next = points[(index + 1) % points.length]!;
    return Math.hypot(next.x - point.x, next.y - point.y);
  });
}

function cornerAngles(points: readonly Point2[]): number[] {
  return points.map((point, index) => {
    const prev = points[(index + points.length - 1) % points.length]!;
    const next = points[(index + 1) % points.length]!;
    const ax = prev.x - point.x;
    const ay = prev.y - point.y;
    const bx = next.x - point.x;
    const by = next.y - point.y;
    const denom = Math.hypot(ax, ay) * Math.hypot(bx, by);
    if (denom < 1e-6) return 0;
    const cosine = Math.max(-1, Math.min(1, (ax * bx + ay * by) / denom));
    return (Math.acos(cosine) * 180) / Math.PI;
  });
}

/** Classify again in mat millimetres, where the camera perspective is already removed. */
function measureMatShape(
  pixelKind: ShapeDetection["kind"],
  outline: readonly Point2[],
  vertices: readonly Point2[],
  center: Point2,
): { kind: ShapeDetection["kind"]; widthMm: number; heightMm: number; angleDeg: number; confidence: number } {
  const size = orientedSize(outline);
  let kind = pixelKind;
  let confidence = 0.7;
  if (vertices.length === 3) {
    kind = "triangle";
    confidence = 0.9;
  } else if (vertices.length === 4) {
    const sides = sideLengths(vertices);
    const angles = cornerAngles(vertices);
    const sideRatio = Math.max(...sides) / Math.max(1e-6, Math.min(...sides));
    const angleError = angles.reduce((sum, angle) => sum + Math.abs(angle - 90), 0) / 4;
    if (angleError < 16 && sideRatio < 1.14) {
      kind = "square";
      confidence = 0.92;
    } else if (angleError < 18) {
      kind = "rectangle";
      confidence = 0.9;
    }
  }
  if (kind !== "triangle" && kind !== "square" && kind !== "rectangle") {
    const area = Math.abs(
      outline.reduce((sum, point, index) => {
        const next = outline[(index + 1) % outline.length]!;
        return sum + point.x * next.y - next.x * point.y;
      }, 0) / 2,
    );
    let peri = 0;
    for (let i = 0; i < outline.length; i++) {
      const next = outline[(i + 1) % outline.length]!;
      peri += Math.hypot(next.x - outline[i]!.x, next.y - outline[i]!.y);
    }
    const circularity = peri > 0 ? (4 * Math.PI * area) / (peri * peri) : 0;
    const aspect = size.width / Math.max(size.height, 1e-6);
    if (circularity > 0.82 && aspect < 1.18) {
      kind = "circle";
      confidence = Math.min(0.99, circularity);
    } else if (circularity > 0.7) {
      kind = "oval";
      confidence = Math.min(0.97, 0.55 + circularity * 0.4);
    }
  }
  let angleDeg = size.angleDeg;
  if (kind === "triangle" && vertices.length === 3) {
    let apex = vertices[0]!;
    let best = -1;
    for (const vertex of vertices) {
      const distance = Math.hypot(vertex.x - center.x, vertex.y - center.y);
      if (distance > best) {
        best = distance;
        apex = vertex;
      }
    }
    angleDeg = (Math.atan2(apex.y - center.y, apex.x - center.x) * 180) / Math.PI;
  } else if (kind === "circle") {
    angleDeg = 0;
  }
  const widthMm = kind === "circle" ? (size.width + size.height) / 2 : size.width;
  const heightMm = kind === "circle" ? widthMm : size.height;
  return { kind, widthMm, heightMm, angleDeg, confidence };
}

export function mapMatOutlineToArm(
  outlineMatMm: readonly Point2[],
  mapPoint: (point: Point2) => Point2,
): Point2[] {
  return outlineMatMm.map((point) => mapPoint(point));
}
