import type { Point2 } from "./contour";
import type { RgbaImage } from "./mat-synth";

export interface CoinSpec {
  id: string;
  label: string;
  diameterMm: number;
}

export const COIN_SPECS: CoinSpec[] = [
  { id: "usd-quarter", label: "US quarter", diameterMm: 24.26 },
  { id: "usd-nickel", label: "US nickel", diameterMm: 21.21 },
  { id: "usd-penny", label: "US penny", diameterMm: 19.05 },
  { id: "usd-dime", label: "US dime", diameterMm: 17.91 },
  { id: "eur-1", label: "EUR 1", diameterMm: 23.25 },
  { id: "eur-2", label: "EUR 2", diameterMm: 25.75 },
  { id: "gbp-1", label: "GBP 1", diameterMm: 23.43 },
  { id: "cad-1", label: "CAD 1", diameterMm: 26.5 },
  { id: "custom", label: "Custom diameter", diameterMm: 25 },
];

export interface FittedEllipse {
  cx: number;
  cy: number;
  /** Full major-axis length in pixels. */
  majorPx: number;
  /** Full minor-axis length in pixels. */
  minorPx: number;
  /** Major-axis angle in degrees. */
  angleDeg: number;
}

export interface DetectedCoin {
  ellipse: FittedEllipse;
  score: number;
}

export interface CoinScale {
  mmPerPx: number;
  tiltDeg: number;
  planeAngleDeg: number;
  diameterMm: number;
}

export interface MeasuredWorkpiece {
  widthMm: number;
  heightMm: number;
  angleDeg: number;
  centerPx: Point2;
  outlinePx: Point2[];
}

export interface CoinMeasurement {
  coins: DetectedCoin[];
  scale: CoinScale;
  workpiece: MeasuredWorkpiece | null;
  spacingMm: number | null;
  baselineDeg: number | null;
  mode: "one-coin" | "two-coin";
  message: string;
}

export function coinById(id: string): CoinSpec {
  return COIN_SPECS.find((coin) => coin.id === id) ?? COIN_SPECS[0]!;
}

export function coinDiameterMm(id: string, customMm: number): number {
  if (id === "custom") return Number.isFinite(customMm) && customMm > 5 ? customMm : 25;
  return coinById(id).diameterMm;
}

function grayAt(image: RgbaImage, x: number, y: number): number {
  const i = (y * image.width + x) * 4;
  return image.data[i]! * 0.299 + image.data[i + 1]! * 0.587 + image.data[i + 2]! * 0.114;
}

function sobel(image: RgbaImage): { mag: Float32Array; width: number; height: number } {
  const { width, height } = image;
  const mag = new Float32Array(width * height);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const gx =
        -grayAt(image, x - 1, y - 1) + grayAt(image, x + 1, y - 1)
        - 2 * grayAt(image, x - 1, y) + 2 * grayAt(image, x + 1, y)
        - grayAt(image, x - 1, y + 1) + grayAt(image, x + 1, y + 1);
      const gy =
        -grayAt(image, x - 1, y - 1) - 2 * grayAt(image, x, y - 1) - grayAt(image, x + 1, y - 1)
        + grayAt(image, x - 1, y + 1) + 2 * grayAt(image, x, y + 1) + grayAt(image, x + 1, y + 1);
      mag[y * width + x] = Math.hypot(gx, gy);
    }
  }
  return { mag, width, height };
}

function downscale(image: RgbaImage, maxWidth = 320): { image: RgbaImage; scale: number } {
  if (image.width <= maxWidth) return { image, scale: 1 };
  const scale = image.width / maxWidth;
  const width = maxWidth;
  const height = Math.max(1, Math.round(image.height / scale));
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const sx = Math.min(image.width - 1, Math.round(x * scale));
      const sy = Math.min(image.height - 1, Math.round(y * scale));
      const src = (sy * image.width + sx) * 4;
      const dst = (y * width + x) * 4;
      data[dst] = image.data[src]!;
      data[dst + 1] = image.data[src + 1]!;
      data[dst + 2] = image.data[src + 2]!;
      data[dst + 3] = 255;
    }
  }
  return { image: { width, height, data }, scale };
}

function houghCandidates(image: RgbaImage): Array<{ cx: number; cy: number; r: number; votes: number }> {
  const { mag, width, height } = sobel(image);
  let peak = 0;
  for (const value of mag) if (value > peak) peak = value;
  const edgeMin = Math.max(28, peak * 0.28);
  const minR = Math.max(7, Math.round(Math.min(width, height) * 0.035));
  const maxR = Math.round(Math.min(width, height) * 0.22);
  const acc = new Map<string, number>();
  const radii: number[] = [];
  for (let r = minR; r <= maxR; r += 2) radii.push(r);
  for (let y = 2; y < height - 2; y++) {
    for (let x = 2; x < width - 2; x++) {
      if (mag[y * width + x]! < edgeMin) continue;
      for (const r of radii) {
        for (let step = 0; step < 16; step++) {
          const theta = (step / 16) * Math.PI * 2;
          const cx = Math.round(x - Math.cos(theta) * r);
          const cy = Math.round(y - Math.sin(theta) * r);
          if (cx < r || cy < r || cx >= width - r || cy >= height - r) continue;
          const key = `${cx >> 1},${cy >> 1},${r}`;
          acc.set(key, (acc.get(key) ?? 0) + 1);
        }
      }
    }
  }
  const ranked = [...acc.entries()]
    .map(([key, votes]) => {
      const [cx, cy, r] = key.split(",").map(Number);
      return { cx: cx! * 2, cy: cy! * 2, r: r!, votes };
    })
    .filter((item) => item.votes >= 8)
    .sort((a, b) => b.votes - a.votes);
  const kept: typeof ranked = [];
  for (const item of ranked) {
    if (kept.some((other) => Math.hypot(other.cx - item.cx, other.cy - item.cy) < Math.max(other.r, item.r) * 0.7)) continue;
    kept.push(item);
    if (kept.length >= 6) break;
  }
  return kept;
}

function fitFilledEllipse(image: RgbaImage, cx: number, cy: number, radius: number): FittedEllipse | null {
  const { width, height } = image;
  const x0 = Math.max(1, Math.floor(cx - radius * 1.45));
  const y0 = Math.max(1, Math.floor(cy - radius * 1.45));
  const x1 = Math.min(width - 2, Math.ceil(cx + radius * 1.45));
  const y1 = Math.min(height - 2, Math.ceil(cy + radius * 1.45));
  const center = grayAt(image, Math.round(cx), Math.round(cy));
  let ring = 0;
  let ringCount = 0;
  for (let step = 0; step < 20; step++) {
    const theta = (step / 20) * Math.PI * 2;
    const x = Math.round(cx + Math.cos(theta) * radius * 1.35);
    const y = Math.round(cy + Math.sin(theta) * radius * 1.35);
    if (x < 0 || y < 0 || x >= width || y >= height) continue;
    ring += grayAt(image, x, y);
    ringCount += 1;
  }
  const background = ringCount ? ring / ringCount : center;
  const brighter = center >= background;
  const threshold = brighter ? (center + background) / 2 : (center + background) / 2;
  const seen = new Uint8Array(width * height);
  const stack = [Math.round(cy) * width + Math.round(cx)];
  const pixels: Point2[] = [];
  while (stack.length) {
    const index = stack.pop()!;
    if (seen[index]) continue;
    seen[index] = 1;
    const x = index % width;
    const y = (index - x) / width;
    if (x < x0 || y < y0 || x > x1 || y > y1) continue;
    const value = grayAt(image, x, y);
    const inside = brighter ? value >= threshold - 8 : value <= threshold + 8;
    if (!inside) continue;
    pixels.push({ x, y });
    stack.push(index - 1, index + 1, index - width, index + width);
  }
  if (pixels.length < 40) return null;
  let sx = 0;
  let sy = 0;
  for (const pixel of pixels) {
    sx += pixel.x;
    sy += pixel.y;
  }
  const mx = sx / pixels.length;
  const my = sy / pixels.length;
  let mu20 = 0;
  let mu02 = 0;
  let mu11 = 0;
  for (const pixel of pixels) {
    const dx = pixel.x - mx;
    const dy = pixel.y - my;
    mu20 += dx * dx;
    mu02 += dy * dy;
    mu11 += dx * dy;
  }
  mu20 /= pixels.length;
  mu02 /= pixels.length;
  mu11 /= pixels.length;
  const trace = mu20 + mu02;
  const det = mu20 * mu02 - mu11 * mu11;
  const gap = Math.sqrt(Math.max(0, trace * trace / 4 - det));
  const lambdaMax = trace / 2 + gap;
  const lambdaMin = Math.max(0.25, trace / 2 - gap);
  const majorPx = 4 * Math.sqrt(lambdaMax);
  const minorPx = 4 * Math.sqrt(lambdaMin);
  if (majorPx < 10 || minorPx / majorPx < 0.45) return null;
  const angleDeg = (Math.atan2(2 * mu11, mu20 - mu02) * 90) / Math.PI;
  const area = Math.PI * (majorPx / 2) * (minorPx / 2);
  const fill = pixels.length / Math.max(1, area);
  if (fill < 0.55 || fill > 1.45) return null;
  return { cx: mx, cy: my, majorPx, minorPx, angleDeg };
}

/** Find coin-like circles, then fit an ellipse so a tilted coin still measures. */
export function detectCoins(image: RgbaImage): DetectedCoin[] {
  const small = downscale(image);
  const found: DetectedCoin[] = [];
  for (const candidate of houghCandidates(small.image)) {
    const ellipse = fitFilledEllipse(small.image, candidate.cx, candidate.cy, candidate.r);
    if (!ellipse) continue;
    const scaled: FittedEllipse = {
      cx: ellipse.cx * small.scale,
      cy: ellipse.cy * small.scale,
      majorPx: ellipse.majorPx * small.scale,
      minorPx: ellipse.minorPx * small.scale,
      angleDeg: ellipse.angleDeg,
    };
    if (found.some((coin) => Math.hypot(coin.ellipse.cx - scaled.cx, coin.ellipse.cy - scaled.cy) < scaled.majorPx * 0.45)) continue;
    const roundness = scaled.minorPx / scaled.majorPx;
    found.push({ ellipse: scaled, score: candidate.votes * roundness });
  }
  return found.sort((a, b) => b.score - a.score).slice(0, 4);
}

export function scaleFromCoin(coin: DetectedCoin, diameterMm: number): CoinScale {
  const major = Math.max(1, coin.ellipse.majorPx);
  const ratio = Math.min(1, coin.ellipse.minorPx / major);
  return {
    mmPerPx: diameterMm / major,
    tiltDeg: (Math.acos(ratio) * 180) / Math.PI,
    planeAngleDeg: coin.ellipse.angleDeg + 90,
    diameterMm,
  };
}

function maskCoins(image: RgbaImage, coins: readonly DetectedCoin[]): Uint8Array {
  const mask = new Uint8Array(image.width * image.height);
  for (const coin of coins) {
    const radius = coin.ellipse.majorPx * 0.62;
    const x0 = Math.max(0, Math.floor(coin.ellipse.cx - radius));
    const y0 = Math.max(0, Math.floor(coin.ellipse.cy - radius));
    const x1 = Math.min(image.width - 1, Math.ceil(coin.ellipse.cx + radius));
    const y1 = Math.min(image.height - 1, Math.ceil(coin.ellipse.cy + radius));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (Math.hypot(x - coin.ellipse.cx, y - coin.ellipse.cy) <= radius) mask[y * image.width + x] = 1;
      }
    }
  }
  return mask;
}

/** Largest contrasting blob that is not a coin, measured with the coin scale. */
export function measureWorkpiece(image: RgbaImage, coins: readonly DetectedCoin[], scale: CoinScale): MeasuredWorkpiece | null {
  const { width, height } = image;
  const blocked = maskCoins(image, coins);
  let border = 0;
  let borderCount = 0;
  for (let x = 0; x < width; x += 4) {
    border += grayAt(image, x, 2) + grayAt(image, x, height - 3);
    borderCount += 2;
  }
  const background = borderCount ? border / borderCount : 128;
  const seen = new Uint8Array(width * height);
  let best: Point2[] = [];
  for (let y = 2; y < height - 2; y += 2) {
    for (let x = 2; x < width - 2; x += 2) {
      const start = y * width + x;
      if (seen[start] || blocked[start]) continue;
      if (Math.abs(grayAt(image, x, y) - background) < 22) continue;
      const blob: Point2[] = [];
      const stack = [start];
      seen[start] = 1;
      while (stack.length) {
        const index = stack.pop()!;
        const px = index % width;
        const py = (index - px) / width;
        if (blocked[index]) continue;
        if (Math.abs(grayAt(image, px, py) - background) < 18) continue;
        blob.push({ x: px, y: py });
        for (const next of [index - 1, index + 1, index - width, index + width]) {
          if (next < 0 || next >= seen.length || seen[next]) continue;
          seen[next] = 1;
          stack.push(next);
        }
      }
      if (blob.length > best.length) best = blob;
    }
  }
  if (best.length < 80) return null;
  let sx = 0;
  let sy = 0;
  for (const pixel of best) {
    sx += pixel.x;
    sy += pixel.y;
  }
  const cx = sx / best.length;
  const cy = sy / best.length;
  let minX = width;
  let minY = height;
  let maxX = 0;
  let maxY = 0;
  for (const pixel of best) {
    minX = Math.min(minX, pixel.x);
    minY = Math.min(minY, pixel.y);
    maxX = Math.max(maxX, pixel.x);
    maxY = Math.max(maxY, pixel.y);
  }
  let angle = 0;
  let bestArea = Infinity;
  let minU = 0;
  let maxU = 0;
  let minV = 0;
  let maxV = 0;
  for (let deg = -90; deg < 90; deg += 2) {
    const trial = (deg * Math.PI) / 180;
    const cos = Math.cos(trial);
    const sin = Math.sin(trial);
    let trialMinU = Infinity;
    let trialMaxU = -Infinity;
    let trialMinV = Infinity;
    let trialMaxV = -Infinity;
    for (const pixel of best) {
      const dx = pixel.x - cx;
      const dy = pixel.y - cy;
      const u = dx * cos + dy * sin;
      const v = -dx * sin + dy * cos;
      trialMinU = Math.min(trialMinU, u);
      trialMaxU = Math.max(trialMaxU, u);
      trialMinV = Math.min(trialMinV, v);
      trialMaxV = Math.max(trialMaxV, v);
    }
    const area = (trialMaxU - trialMinU) * (trialMaxV - trialMinV);
    if (area < bestArea) {
      bestArea = area;
      angle = trial;
      minU = trialMinU;
      maxU = trialMaxU;
      minV = trialMinV;
      maxV = trialMaxV;
    }
  }
  const tilt = (scale.tiltDeg * Math.PI) / 180;
  const foreshorten = Math.max(0.55, Math.cos(tilt));
  const widthPx = maxU - minU;
  const heightPx = (maxV - minV) / foreshorten;
  const outlinePx = [
    { x: minX, y: minY },
    { x: maxX, y: minY },
    { x: maxX, y: maxY },
    { x: minX, y: maxY },
  ];
  return {
    widthMm: widthPx * scale.mmPerPx,
    heightMm: heightPx * scale.mmPerPx,
    angleDeg: (angle * 180) / Math.PI,
    centerPx: { x: cx, y: cy },
    outlinePx,
  };
}

export function measureWithCoins(
  image: RgbaImage,
  diameterMm: number,
  spacingMm?: number,
): CoinMeasurement | null {
  const coins = detectCoins(image);
  if (!coins.length) return null;
  const primary = coins[0]!;
  let scale = scaleFromCoin(primary, diameterMm);
  let mode: CoinMeasurement["mode"] = "one-coin";
  let spacing: number | null = null;
  let baselineDeg: number | null = null;
  const partner = coins.find((coin) => coin !== primary
    && Math.abs(coin.ellipse.majorPx - primary.ellipse.majorPx) / primary.ellipse.majorPx < 0.28
    && Math.hypot(coin.ellipse.cx - primary.ellipse.cx, coin.ellipse.cy - primary.ellipse.cy) > primary.ellipse.majorPx * 1.15);
  if (partner) {
    const a = primary.ellipse;
    const b = partner.ellipse;
    const distPx = Math.hypot(b.cx - a.cx, b.cy - a.cy);
    baselineDeg = (Math.atan2(b.cy - a.cy, b.cx - a.cx) * 180) / Math.PI;
    if (spacingMm && spacingMm > 5 && distPx > 8) {
      scale = { ...scale, mmPerPx: spacingMm / distPx, planeAngleDeg: baselineDeg };
      spacing = spacingMm;
    } else {
      spacing = distPx * scale.mmPerPx;
    }
    mode = "two-coin";
  }
  const used = mode === "two-coin" && partner ? [primary, partner] : [primary];
  const workpiece = measureWorkpiece(image, used, scale);
  const coinWord = mode === "two-coin" ? "Two coins" : "One coin";
  const size = workpiece
    ? ` Workpiece ${workpiece.widthMm.toFixed(1)} × ${workpiece.heightMm.toFixed(1)} mm.`
    : " No workpiece outline stood out from the background.";
  return {
    coins: used,
    scale,
    workpiece,
    spacingMm: spacing,
    baselineDeg,
    mode,
    message: `${coinWord}: ${scale.mmPerPx.toFixed(3)} mm/px, tilt ${scale.tiltDeg.toFixed(1)}°.${size}`,
  };
}

/** Map a camera pixel into arm millimetres using the capture pose and coin scale. */
export function coinPixelToArm(
  pixel: Point2,
  image: { width: number; height: number },
  pose: { x: number; y: number },
  scale: CoinScale,
  baselineDeg: number | null,
): Point2 {
  const dx = (pixel.x - image.width / 2) * scale.mmPerPx;
  const dy = (pixel.y - image.height / 2) * scale.mmPerPx;
  const yaw = ((baselineDeg ?? 0) * Math.PI) / 180;
  const cos = Math.cos(-yaw);
  const sin = Math.sin(-yaw);
  return {
    x: pose.x + dx * cos - dy * sin,
    y: pose.y + dx * sin + dy * cos,
  };
}

function fillEllipse(
  image: RgbaImage,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  angleDeg: number,
  color: [number, number, number],
): void {
  const angle = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const reach = Math.ceil(Math.max(rx, ry) + 2);
  for (let y = Math.floor(cy - reach); y <= cy + reach; y++) {
    for (let x = Math.floor(cx - reach); x <= cx + reach; x++) {
      if (x < 0 || y < 0 || x >= image.width || y >= image.height) continue;
      const dx = x - cx;
      const dy = y - cy;
      const u = dx * cos + dy * sin;
      const v = -dx * sin + dy * cos;
      const edge = (u * u) / (rx * rx) + (v * v) / (ry * ry);
      if (edge > 1) continue;
      const i = (y * image.width + x) * 4;
      const shade = edge > 0.82 ? 0.72 : 1;
      image.data[i] = Math.round(color[0] * shade);
      image.data[i + 1] = Math.round(color[1] * shade);
      image.data[i + 2] = Math.round(color[2] * shade);
      image.data[i + 3] = 255;
    }
  }
}

function fillRect(image: RgbaImage, cx: number, cy: number, w: number, h: number, angleDeg: number, color: [number, number, number]): void {
  const angle = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const reach = Math.ceil(Math.hypot(w, h) / 2 + 2);
  for (let y = Math.floor(cy - reach); y <= cy + reach; y++) {
    for (let x = Math.floor(cx - reach); x <= cx + reach; x++) {
      if (x < 0 || y < 0 || x >= image.width || y >= image.height) continue;
      const dx = x - cx;
      const dy = y - cy;
      const u = dx * cos + dy * sin;
      const v = -dx * sin + dy * cos;
      if (Math.abs(u) > w / 2 || Math.abs(v) > h / 2) continue;
      const i = (y * image.width + x) * 4;
      image.data[i] = color[0];
      image.data[i + 1] = color[1];
      image.data[i + 2] = color[2];
      image.data[i + 3] = 255;
    }
  }
}

export interface CoinSceneOptions {
  width?: number;
  height?: number;
  diameterMm?: number;
  mmPerPx?: number;
  tiltDeg?: number;
  coinAngleDeg?: number;
  coins?: 1 | 2;
  spacingMm?: number;
  workpieceMm?: { width: number; height: number; angleDeg: number };
}

/** Synthetic HUENIT-style frame with no green mat: a workpiece and one or two coins. */
export function renderCoinScene(options: CoinSceneOptions = {}): RgbaImage {
  const width = options.width ?? 640;
  const height = options.height ?? 480;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 92;
    data[i + 1] = 78;
    data[i + 2] = 64;
    data[i + 3] = 255;
  }
  const image = { width, height, data };
  const mmPerPx = options.mmPerPx ?? 0.28;
  const diameterMm = options.diameterMm ?? 24.26;
  const tilt = ((options.tiltDeg ?? 0) * Math.PI) / 180;
  const radius = diameterMm / mmPerPx / 2;
  const minor = radius * Math.cos(tilt);
  const piece = options.workpieceMm ?? { width: 76, height: 76, angleDeg: 12 };
  fillRect(image, width * 0.42, height * 0.55, piece.width / mmPerPx, piece.height / mmPerPx, piece.angleDeg, [196, 154, 104]);
  const coinAngle = options.coinAngleDeg ?? 18;
  const coinX = width * 0.78;
  const coinY = height * 0.24;
  fillEllipse(image, coinX, coinY, radius, minor, coinAngle, [198, 202, 208]);
  if ((options.coins ?? 1) === 2) {
    const spacing = options.spacingMm ?? 48;
    fillEllipse(image, coinX - spacing / mmPerPx, coinY + 8, radius, minor, coinAngle, [186, 168, 112]);
  }
  return image;
}

export function ellipseOutline(ellipse: FittedEllipse, steps = 36): Point2[] {
  const angle = (ellipse.angleDeg * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const points: Point2[] = [];
  for (let i = 0; i < steps; i++) {
    const theta = (i / steps) * Math.PI * 2;
    const u = Math.cos(theta) * ellipse.majorPx / 2;
    const v = Math.sin(theta) * ellipse.minorPx / 2;
    points.push({ x: ellipse.cx + u * cos - v * sin, y: ellipse.cy + u * sin + v * cos });
  }
  return points;
}
