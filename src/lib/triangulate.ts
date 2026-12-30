import type { Point2 } from "./contour";
import type { RgbaImage } from "./mat-synth";

export interface DotHit {
  pixel: Point2;
  score: number;
}

export interface HeightCalibration {
  z1: number;
  pixel1: Point2;
  z2: number;
  pixel2: Point2;
  capture: { x: number; y: number; z: number };
}

function lumaAt(image: RgbaImage, x: number, y: number): number {
  const i = (y * image.width + x) * 4;
  return 0.299 * image.data[i]! + 0.587 * image.data[i + 1]! + 0.114 * image.data[i + 2]!;
}

/** Find a compact laser dot. Grid lines are long, so a small bright peak wins. */
export function detectLaserDot(image: RgbaImage): DotHit | null {
  let best: DotHit | null = null;
  const step = 1;
  for (let y = 3; y < image.height - 3; y += step) {
    for (let x = 3; x < image.width - 3; x += step) {
      const center = lumaAt(image, x, y);
      if (center < 246) continue;
      if (center < lumaAt(image, x - 1, y) || center < lumaAt(image, x + 1, y)) continue;
      if (center < lumaAt(image, x, y - 1) || center < lumaAt(image, x, y + 1)) continue;
      let bright = 0;
      let sumX = 0;
      let sumY = 0;
      for (let dy = -3; dy <= 3; dy++) {
        for (let dx = -3; dx <= 3; dx++) {
          const value = lumaAt(image, x + dx, y + dy);
          if (value > 240) {
            bright += 1;
            sumX += x + dx;
            sumY += y + dy;
          }
        }
      }
      if (bright < 3 || bright > 28) continue;
      let surround = 0;
      let surroundCount = 0;
      for (let dy = -6; dy <= 6; dy++) {
        for (let dx = -6; dx <= 6; dx++) {
          if (Math.abs(dx) <= 3 && Math.abs(dy) <= 3) continue;
          surround += lumaAt(image, x + dx, y + dy);
          surroundCount += 1;
        }
      }
      const contrast = center - surround / surroundCount;
      if (contrast < 40) continue;
      const score = center + contrast + bright;
      if (!best || score > best.score) {
        best = { pixel: { x: sumX / bright, y: sumY / bright }, score };
      }
    }
  }
  return best;
}

export function calibrationSpan(cal: HeightCalibration): number {
  return Math.hypot(cal.pixel2.x - cal.pixel1.x, cal.pixel2.y - cal.pixel1.y);
}

/**
 * Surface height above the bare-mat reference.
 * Positive means the surface is higher than the mat, toward the camera.
 */
export function heightFromDot(cal: HeightCalibration, pixel: Point2): number | null {
  const span = calibrationSpan(cal);
  const dz = cal.z2 - cal.z1;
  if (span < 1.5 || Math.abs(dz) < 0.4) return null;
  const vx = (cal.pixel2.x - cal.pixel1.x) / span;
  const vy = (cal.pixel2.y - cal.pixel1.y) / span;
  const along = (pixel.x - cal.pixel1.x) * vx + (pixel.y - cal.pixel1.y) * vy;
  const mmPerPx = dz / span;
  return along * mmPerPx;
}

/**
 * Workpiece height above the bare mat.
 * `barePixel` is the dot on the bare mat at the same arm Z used for the workpiece snap.
 * A higher surface is closer to the laser, which matches a lower arm Z when Z+ is up.
 */
export function workpieceHeightFromDot(cal: HeightCalibration, barePixel: Point2, dotPixel: Point2): number | null {
  const bare = heightFromDot(cal, barePixel);
  const hit = heightFromDot(cal, dotPixel);
  if (bare == null || hit == null) return null;
  return bare - hit;
}

export function paintDot(image: RgbaImage, pixel: Point2, radius = 3): void {
  const cx = Math.round(pixel.x);
  const cy = Math.round(pixel.y);
  for (let y = cy - radius; y <= cy + radius; y++) {
    for (let x = cx - radius; x <= cx + radius; x++) {
      if (x < 0 || y < 0 || x >= image.width || y >= image.height) continue;
      if (Math.hypot(x - cx, y - cy) > radius) continue;
      const i = (y * image.width + x) * 4;
      image.data[i] = 255;
      image.data[i + 1] = 255;
      image.data[i + 2] = 255;
      image.data[i + 3] = 255;
    }
  }
}
