import type { Point2 } from "./contour";
import { polygonBounds, principalAngle } from "./contour";

export interface JobPlacement {
  centerX: number;
  centerY: number;
  widthMm: number;
  heightMm: number;
  rotationDeg: number;
}

export function snapRotation(degrees: number, enabled: boolean): number {
  if (!enabled) return degrees;
  const snapped = Math.round(degrees / 90) * 90;
  return Math.abs(degrees - snapped) <= 8 ? snapped : degrees;
}

export function designPointToArm(localX: number, localY: number, place: JobPlacement): Point2 {
  const rad = (place.rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const x = localX - place.widthMm / 2;
  const y = localY - place.heightMm / 2;
  return {
    x: place.centerX + x * cos - y * sin,
    y: place.centerY + x * sin + y * cos,
  };
}

export function fitPlacementInside(
  borderArm: readonly Point2[],
  designWidth: number,
  designHeight: number,
  marginMm = 3,
): JobPlacement | null {
  if (borderArm.length < 3 || designWidth <= 0 || designHeight <= 0) return null;
  const bounds = polygonBounds(borderArm);
  const angle = principalAngle(borderArm);
  const rotationDeg = (angle * 180) / Math.PI;
  const availW = Math.max(1, bounds.maxX - bounds.minX - marginMm * 2);
  const availH = Math.max(1, bounds.maxY - bounds.minY - marginMm * 2);
  const scale = Math.min(availW / designWidth, availH / designHeight);
  return {
    centerX: bounds.cx,
    centerY: bounds.cy,
    widthMm: designWidth * scale,
    heightMm: designHeight * scale,
    rotationDeg,
  };
}

export function placementCorners(place: JobPlacement): Point2[] {
  return [
    designPointToArm(0, 0, place),
    designPointToArm(place.widthMm, 0, place),
    designPointToArm(place.widthMm, place.heightMm, place),
    designPointToArm(0, place.heightMm, place),
  ];
}
