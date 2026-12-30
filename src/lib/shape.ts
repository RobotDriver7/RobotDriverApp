import type { Point2 } from "./contour";

export type ShapeKind = "triangle" | "square" | "rectangle" | "circle" | "oval" | "unknown";
export type CenterMode = "centroid" | "incenter";

export interface ShapeDetection {
  kind: ShapeKind;
  confidence: number;
  outline: Point2[];
  vertices: Point2[];
  centroid: Point2;
  incenter: Point2 | null;
  width: number;
  height: number;
  radius: number | null;
  angleDeg: number;
  area: number;
}

export interface GrayImage {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

function grayAt(data: Uint8ClampedArray, width: number, x: number, y: number): number {
  const i = (y * width + x) * 4;
  return 0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]!;
}

function largestBlob(mask: Uint8Array, width: number, height: number): number[] | null {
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
      const neighbors = [
        [x - 1, y],
        [x + 1, y],
        [x, y - 1],
        [x, y + 1],
      ];
      for (const [nx, ny] of neighbors) {
        if (nx! < 0 || ny! < 0 || nx! >= width || ny! >= height) continue;
        const next = ny! * width + nx!;
        if (seen[next] || !mask[next]) continue;
        seen[next] = 1;
        stack.push(next);
      }
    }
    if (!best || cells.length > best.length) best = cells;
  }
  return best;
}

function blobMask(image: GrayImage, wantDark: boolean): { mask: Uint8Array; cells: number[] } | null {
  const { data, width, height } = image;
  const border: number[] = [];
  for (let x = 0; x < width; x++) {
    border.push(grayAt(data, width, x, 0), grayAt(data, width, x, height - 1));
  }
  for (let y = 0; y < height; y++) {
    border.push(grayAt(data, width, 0, y), grayAt(data, width, width - 1, y));
  }
  const background = median(border);
  const mask = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const value = grayAt(data, width, x, y);
      const foreground = wantDark ? value < background - 18 : value > background + 18;
      mask[y * width + x] = foreground ? 1 : 0;
    }
  }
  const cells = largestBlob(mask, width, height);
  if (!cells || cells.length < 40) return null;
  if (cells.length > width * height * 0.85) return null;
  return { mask, cells };
}

function boundaryPoints(cells: number[], width: number, height: number): Point2[] {
  const inside = new Uint8Array(width * height);
  for (const index of cells) inside[index] = 1;
  const points: Point2[] = [];
  for (const index of cells) {
    const x = index % width;
    const y = (index / width) | 0;
    const edge =
      x === 0 ||
      y === 0 ||
      x === width - 1 ||
      y === height - 1 ||
      !inside[index - 1] ||
      !inside[index + 1] ||
      !inside[index - width] ||
      !inside[index + width];
    if (edge) points.push({ x, y });
  }
  return points;
}

function cross(o: Point2, a: Point2, b: Point2): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

export function convexHull(points: readonly Point2[]): Point2[] {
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

function dist(a: Point2, b: Point2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function perpendicularDistance(point: Point2, a: Point2, b: Point2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy) || 1;
  return Math.abs(dy * point.x - dx * point.y + b.x * a.y - b.y * a.x) / length;
}

function rdp(points: Point2[], epsilon: number): Point2[] {
  if (points.length < 3) return points;
  let maxDist = 0;
  let index = 0;
  const end = points.length - 1;
  for (let i = 1; i < end; i++) {
    const d = perpendicularDistance(points[i]!, points[0]!, points[end]!);
    if (d > maxDist) {
      maxDist = d;
      index = i;
    }
  }
  if (maxDist > epsilon) {
    const left = rdp(points.slice(0, index + 1), epsilon);
    const right = rdp(points.slice(index), epsilon);
    return left.slice(0, -1).concat(right);
  }
  return [points[0]!, points[end]!];
}

export function approxPoly(points: readonly Point2[], epsilon: number): Point2[] {
  if (points.length < 3) return [...points];
  let far = 1;
  let farDist = -1;
  for (let i = 1; i < points.length; i++) {
    const d = dist(points[0]!, points[i]!);
    if (d > farDist) {
      farDist = d;
      far = i;
    }
  }
  const first = rdp(points.slice(0, far + 1) as Point2[], epsilon);
  const second = rdp([...points.slice(far), points[0]!] as Point2[], epsilon);
  const simplified = first.slice(0, -1).concat(second.slice(0, -1));
  return simplified.length >= 3 ? simplified : [...points];
}

export function polygonArea(points: readonly Point2[]): number {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!;
    const b = points[(i + 1) % points.length]!;
    area += a.x * b.y - b.x * a.y;
  }
  return Math.abs(area) / 2;
}

export function polygonPerimeter(points: readonly Point2[]): number {
  let peri = 0;
  for (let i = 0; i < points.length; i++) peri += dist(points[i]!, points[(i + 1) % points.length]!);
  return peri;
}

export function polygonCentroid(points: readonly Point2[]): Point2 {
  let area = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!;
    const b = points[(i + 1) % points.length]!;
    const crossValue = a.x * b.y - b.x * a.y;
    area += crossValue;
    cx += (a.x + b.x) * crossValue;
    cy += (a.y + b.y) * crossValue;
  }
  if (Math.abs(area) < 1e-9) {
    const n = points.length || 1;
    return {
      x: points.reduce((sum, point) => sum + point.x, 0) / n,
      y: points.reduce((sum, point) => sum + point.y, 0) / n,
    };
  }
  return { x: cx / (3 * area), y: cy / (3 * area) };
}

export function triangleIncenter(vertices: readonly Point2[]): Point2 | null {
  if (vertices.length !== 3) return null;
  const [a, b, c] = vertices as [Point2, Point2, Point2];
  const sideA = dist(b, c);
  const sideB = dist(a, c);
  const sideC = dist(a, b);
  const peri = sideA + sideB + sideC;
  if (peri < 1e-9) return null;
  return {
    x: (sideA * a.x + sideB * b.x + sideC * c.x) / peri,
    y: (sideA * a.y + sideB * b.y + sideC * c.y) / peri,
  };
}

export interface MinAreaRect {
  center: Point2;
  width: number;
  height: number;
  angleDeg: number;
  corners: Point2[];
}

export function minAreaRect(points: readonly Point2[]): MinAreaRect | null {
  const hull = convexHull(points);
  if (hull.length < 2) return null;
  let best: MinAreaRect | null = null;
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i]!;
    const b = hull[(i + 1) % hull.length]!;
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    const cos = Math.cos(-angle);
    const sin = Math.sin(-angle);
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const point of hull) {
      const x = point.x * cos - point.y * sin;
      const y = point.x * sin + point.y * cos;
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
    const width = maxX - minX;
    const height = maxY - minY;
    const area = width * height;
    if (!best || area < best.width * best.height) {
      const cx = (minX + maxX) / 2;
      const cy = (minY + maxY) / 2;
      const backCos = Math.cos(angle);
      const backSin = Math.sin(angle);
      const center = { x: cx * backCos - cy * backSin, y: cx * backSin + cy * backCos };
      const local = [
        { x: minX, y: minY },
        { x: maxX, y: minY },
        { x: maxX, y: maxY },
        { x: minX, y: maxY },
      ];
      best = {
        center,
        width,
        height,
        angleDeg: (angle * 180) / Math.PI,
        corners: local.map((point) => ({
          x: point.x * backCos - point.y * backSin,
          y: point.x * backSin + point.y * backCos,
        })),
      };
    }
  }
  if (!best) return null;
  if (best.width < best.height) {
    return {
      ...best,
      width: best.height,
      height: best.width,
      angleDeg: best.angleDeg + 90,
    };
  }
  return best;
}

export interface EllipseFit {
  center: Point2;
  major: number;
  minor: number;
  angleDeg: number;
}

export function fitEllipseFromPoints(points: readonly Point2[]): EllipseFit | null {
  if (points.length < 5) return null;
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
  xx /= points.length;
  yy /= points.length;
  xy /= points.length;
  const trace = xx + yy;
  const det = xx * yy - xy * xy;
  const disc = Math.max(0, (trace * trace) / 4 - det);
  const root = Math.sqrt(disc);
  const lambda1 = trace / 2 + root;
  const lambda2 = Math.max(1e-9, trace / 2 - root);
  const angle = 0.5 * Math.atan2(2 * xy, xx - yy);
  return {
    center: { x: mx, y: my },
    major: Math.sqrt(2 * Math.max(lambda1, lambda2)),
    minor: Math.sqrt(2 * Math.min(lambda1, lambda2)),
    angleDeg: (angle * 180) / Math.PI,
  };
}

function momentsFromCells(cells: number[], width: number): { centroid: Point2; ellipse: EllipseFit | null; area: number } {
  let sx = 0;
  let sy = 0;
  for (const index of cells) {
    sx += index % width;
    sy += (index / width) | 0;
  }
  const area = cells.length;
  const centroid = { x: sx / area, y: sy / area };
  let xx = 0;
  let yy = 0;
  let xy = 0;
  for (const index of cells) {
    const dx = (index % width) - centroid.x;
    const dy = ((index / width) | 0) - centroid.y;
    xx += dx * dx;
    yy += dy * dy;
    xy += dx * dy;
  }
  xx /= area;
  yy /= area;
  xy /= area;
  const trace = xx + yy;
  const det = xx * yy - xy * xy;
  const disc = Math.max(0, (trace * trace) / 4 - det);
  const root = Math.sqrt(disc);
  const lambda1 = trace / 2 + root;
  const lambda2 = Math.max(1e-9, trace / 2 - root);
  const angle = 0.5 * Math.atan2(2 * xy, xx - yy);
  return {
    centroid,
    area,
    ellipse: {
      center: centroid,
      major: 2 * Math.sqrt(Math.max(lambda1, 0)),
      minor: 2 * Math.sqrt(lambda2),
      angleDeg: (angle * 180) / Math.PI,
    },
  };
}

function angleOf(a: Point2, b: Point2): number {
  return (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
}

function normalizeAngle(degrees: number, period: number): number {
  let value = degrees % period;
  if (value < 0) value += period;
  return value;
}

function sideLengths(vertices: readonly Point2[]): number[] {
  return vertices.map((point, index) => dist(point, vertices[(index + 1) % vertices.length]!));
}

function cornerAngles(vertices: readonly Point2[]): number[] {
  return vertices.map((point, index) => {
    const prev = vertices[(index + vertices.length - 1) % vertices.length]!;
    const next = vertices[(index + 1) % vertices.length]!;
    const ax = prev.x - point.x;
    const ay = prev.y - point.y;
    const bx = next.x - point.x;
    const by = next.y - point.y;
    const denom = Math.hypot(ax, ay) * Math.hypot(bx, by) || 1;
    const cos = Math.min(1, Math.max(-1, (ax * bx + ay * by) / denom));
    return (Math.acos(cos) * 180) / Math.PI;
  });
}

function bestPolygon(hull: Point2[], peri: number, circularity: number): Point2[] {
  const tight = approxPoly(hull, Math.max(1.6, peri * 0.025));
  if (circularity > 0.86) return tight;
  if (tight.length === 3 || tight.length === 4) return tight;
  for (const factor of [0.035, 0.045, 0.06, 0.08]) {
    const vertices = approxPoly(hull, Math.max(1.6, peri * factor));
    if (vertices.length === 3 || vertices.length === 4) return vertices;
  }
  return tight;
}

function classify(vertices: Point2[], outline: Point2[], area: number, ellipse: EllipseFit | null): {
  kind: ShapeKind;
  confidence: number;
} {
  const peri = polygonPerimeter(outline);
  const circularity = peri > 0 ? (4 * Math.PI * area) / (peri * peri) : 0;
  if (vertices.length === 3) {
    const sides = sideLengths(vertices);
    const longest = Math.max(...sides);
    const shortest = Math.min(...sides);
    const regularity = shortest / Math.max(longest, 1e-6);
    return { kind: "triangle", confidence: Math.min(0.99, 0.72 + 0.25 * regularity) };
  }
  if (vertices.length === 4) {
    const sides = sideLengths(vertices);
    const angles = cornerAngles(vertices);
    const sideRatio = Math.max(...sides) / Math.max(1e-6, Math.min(...sides));
    const angleError = angles.reduce((sum, angle) => sum + Math.abs(angle - 90), 0) / 4;
    const rectangular = angleError < 18;
    if (rectangular && sideRatio < 1.12) {
      return { kind: "square", confidence: Math.min(0.99, 0.78 + (1.12 - sideRatio) + (18 - angleError) / 80) };
    }
    if (rectangular) {
      return { kind: "rectangle", confidence: Math.min(0.98, 0.74 + (18 - angleError) / 60) };
    }
  }
  const aspect = ellipse ? ellipse.major / Math.max(ellipse.minor, 1e-6) : 1;
  if (circularity > 0.82 && aspect < 1.18) {
    return { kind: "circle", confidence: Math.min(0.99, circularity) };
  }
  if (circularity > 0.72 && aspect >= 1.12) {
    return { kind: "oval", confidence: Math.min(0.97, 0.55 + circularity * 0.4) };
  }
  if (vertices.length === 4) return { kind: "rectangle", confidence: 0.55 };
  if (circularity > 0.65) return { kind: aspect < 1.2 ? "circle" : "oval", confidence: 0.5 };
  return { kind: "unknown", confidence: 0.3 };
}

function triangleAngle(vertices: Point2[], center: Point2): number {
  let apex = vertices[0]!;
  let best = -1;
  for (const vertex of vertices) {
    const d = dist(vertex, center);
    if (d > best) {
      best = d;
      apex = vertex;
    }
  }
  return (Math.atan2(apex.y - center.y, apex.x - center.x) * 180) / Math.PI;
}

function detectFromBlob(image: GrayImage, cells: number[]): ShapeDetection | null {
  const outline = boundaryPoints(cells, image.width, image.height);
  if (outline.length < 8) return null;
  const hull = convexHull(outline);
  const peri = polygonPerimeter(hull);
  const moments = momentsFromCells(cells, image.width);
  const ellipse = moments.ellipse ?? fitEllipseFromPoints(hull);
  const rect = minAreaRect(hull);
  const area = polygonArea(hull) || moments.area;
  const circularity = peri > 0 ? (4 * Math.PI * moments.area) / (peri * peri) : 0;
  const vertices = bestPolygon(hull, peri, circularity);
  const classified = classify(vertices, hull, moments.area, ellipse);
  const centroid = polygonCentroid(hull.length >= 3 ? hull : outline);
  const incenter = classified.kind === "triangle" ? triangleIncenter(vertices) : null;
  let width = rect?.width ?? 0;
  let height = rect?.height ?? 0;
  let angleDeg = rect?.angleDeg ?? 0;
  let radius: number | null = null;
  if (classified.kind === "circle" && ellipse) {
    radius = (ellipse.major + ellipse.minor) / 2;
    width = radius * 2;
    height = radius * 2;
    angleDeg = 0;
  } else if (classified.kind === "oval" && ellipse) {
    width = ellipse.major * 2;
    height = ellipse.minor * 2;
    angleDeg = ellipse.angleDeg;
  } else if (classified.kind === "triangle") {
    angleDeg = triangleAngle(vertices, incenter ?? centroid);
    width = rect?.width ?? peri / 3;
    height = rect?.height ?? peri / 3;
  } else if (classified.kind === "square" && rect) {
    angleDeg = normalizeAngle(rect.angleDeg, 90);
    const side = (rect.width + rect.height) / 2;
    width = side;
    height = side;
  } else if (rect) {
    angleDeg = rect.angleDeg;
  }
  return {
    kind: classified.kind,
    confidence: classified.confidence,
    outline: hull,
    vertices,
    centroid,
    incenter,
    width,
    height,
    radius,
    angleDeg,
    area,
  };
}

/** Find the workpiece contour and classify triangle, square, rectangle, circle, or oval. */
export function detectWorkpieceShape(image: GrayImage): ShapeDetection | null {
  if (image.width < 8 || image.height < 8) return null;
  const candidates: ShapeDetection[] = [];
  for (const dark of [true, false]) {
    const blob = blobMask(image, dark);
    if (!blob) continue;
    const found = detectFromBlob(image, blob.cells);
    if (found) candidates.push(found);
  }
  candidates.sort((a, b) => b.confidence * b.area - a.confidence * a.area);
  return candidates[0] ?? null;
}

export function shapeCenter(shape: ShapeDetection, mode: CenterMode): Point2 {
  if (shape.kind === "triangle" && mode === "incenter" && shape.incenter) return shape.incenter;
  return shape.centroid;
}

export function mapShape(shape: ShapeDetection, mapPoint: (point: Point2) => Point2 | null): ShapeDetection | null {
  const outline: Point2[] = [];
  for (const point of shape.outline) {
    const mapped = mapPoint(point);
    if (!mapped) return null;
    outline.push(mapped);
  }
  const vertices: Point2[] = [];
  for (const point of shape.vertices) {
    const mapped = mapPoint(point);
    if (!mapped) return null;
    vertices.push(mapped);
  }
  const centroid = mapPoint(shape.centroid);
  if (!centroid) return null;
  const incenter = shape.incenter ? mapPoint(shape.incenter) : null;
  if (shape.incenter && !incenter) return null;
  const rebuilt = detectFromOutline(outline, vertices, shape.kind, shape.confidence);
  if (!rebuilt) return null;
  return { ...rebuilt, centroid, incenter, kind: shape.kind, confidence: shape.confidence };
}

function detectFromOutline(
  outline: Point2[],
  vertices: Point2[],
  kind: ShapeKind,
  confidence: number,
): ShapeDetection | null {
  const hull = convexHull(outline);
  const rect = minAreaRect(hull);
  const ellipse = fitEllipseFromPoints(hull);
  const centroid = polygonCentroid(hull);
  const incenter = kind === "triangle" ? triangleIncenter(vertices.length === 3 ? vertices : approxPoly(hull, 2)) : null;
  let width = rect?.width ?? 0;
  let height = rect?.height ?? 0;
  let angleDeg = rect?.angleDeg ?? 0;
  let radius: number | null = null;
  if (kind === "circle" && ellipse) {
    radius = (ellipse.major + ellipse.minor) / 2;
    width = radius * 2;
    height = radius * 2;
    angleDeg = 0;
  } else if (kind === "oval" && ellipse) {
    width = ellipse.major * 2;
    height = ellipse.minor * 2;
    angleDeg = ellipse.angleDeg;
  } else if (kind === "triangle") {
    angleDeg = triangleAngle(vertices.length === 3 ? vertices : hull, incenter ?? centroid);
  } else if (kind === "square" && rect) {
    angleDeg = normalizeAngle(rect.angleDeg, 90);
    const side = (rect.width + rect.height) / 2;
    width = side;
    height = side;
  }
  return {
    kind,
    confidence,
    outline: hull,
    vertices: vertices.length ? vertices : hull,
    centroid,
    incenter,
    width,
    height,
    radius,
    angleDeg,
    area: polygonArea(hull),
  };
}

export function renderSyntheticShape(
  kind: Exclude<ShapeKind, "unknown">,
  options: {
    width?: number;
    height?: number;
    cx?: number;
    cy?: number;
    size?: number;
    aspect?: number;
    angleDeg?: number;
    dark?: boolean;
  } = {},
): GrayImage & { truth: { cx: number; cy: number; angleDeg: number; kind: ShapeKind } } {
  const width = options.width ?? 240;
  const height = options.height ?? 240;
  const cx = options.cx ?? width / 2;
  const cy = options.cy ?? height / 2;
  const size = options.size ?? 70;
  const aspect = options.aspect ?? (kind === "rectangle" || kind === "oval" ? 1.7 : 1);
  const angle = ((options.angleDeg ?? 0) * Math.PI) / 180;
  const dark = options.dark ?? true;
  const data = new Uint8ClampedArray(width * height * 4);
  const bg = dark ? 230 : 30;
  const fg = dark ? 28 : 220;
  const cos = Math.cos(-angle);
  const sin = Math.sin(-angle);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const lx = dx * cos - dy * sin;
      const ly = dx * sin + dy * cos;
      let inside = false;
      if (kind === "circle") inside = Math.hypot(lx, ly) <= size;
      else if (kind === "oval") inside = (lx * lx) / (size * aspect * size * aspect) + (ly * ly) / (size * size) <= 1;
      else if (kind === "square") inside = Math.abs(lx) <= size && Math.abs(ly) <= size;
      else if (kind === "rectangle") inside = Math.abs(lx) <= size * aspect && Math.abs(ly) <= size;
      else {
        const verts = [
          { x: 0, y: -size },
          { x: size * 0.95, y: size * 0.7 },
          { x: -size * 0.95, y: size * 0.7 },
        ];
        inside = pointInTriangle({ x: lx, y: ly }, verts[0]!, verts[1]!, verts[2]!);
      }
      const value = inside ? fg : bg;
      const i = (y * width + x) * 4;
      data[i] = value;
      data[i + 1] = value;
      data[i + 2] = value;
      data[i + 3] = 255;
    }
  }
  const truthAngle =
    kind === "circle" ? 0 : kind === "triangle" ? (options.angleDeg ?? 0) - 90 : (options.angleDeg ?? 0);
  let truthX = cx;
  let truthY = cy;
  if (kind === "triangle") {
    const local = [
      { x: 0, y: -size },
      { x: size * 0.95, y: size * 0.7 },
      { x: -size * 0.95, y: size * 0.7 },
    ];
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    truthX = cx + local.reduce((sum, point) => sum + point.x * cosA - point.y * sinA, 0) / 3;
    truthY = cy + local.reduce((sum, point) => sum + point.x * sinA + point.y * cosA, 0) / 3;
  }
  return { data, width, height, truth: { cx: truthX, cy: truthY, angleDeg: truthAngle, kind } };
}

function pointInTriangle(p: Point2, a: Point2, b: Point2, c: Point2): boolean {
  const s = (p: Point2, q: Point2, r: Point2) => (p.x - r.x) * (q.y - r.y) - (q.x - r.x) * (p.y - r.y);
  const b1 = s(p, a, b) < 0;
  const b2 = s(p, b, c) < 0;
  const b3 = s(p, c, a) < 0;
  return b1 === b2 && b2 === b3;
}

export function angleDelta(a: number, b: number, period: number): number {
  let delta = Math.abs(a - b) % period;
  if (delta > period / 2) delta = period - delta;
  return delta;
}

export { angleOf };
