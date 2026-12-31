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

export const DEFAULT_PLACEMENT: JobPlacement = {
  centerX: 0,
  centerY: 200,
  widthMm: 40,
  heightMm: 40,
  rotationDeg: 0,
};

/** Restore the placement saved when the design was first put on the mat. */
export function resetPlacement(baseline: JobPlacement): JobPlacement {
  return {
    centerX: baseline.centerX,
    centerY: baseline.centerY,
    widthMm: baseline.widthMm,
    heightMm: baseline.heightMm,
    rotationDeg: baseline.rotationDeg,
  };
}

export type PlaceAnchor = "center" | "corner";

/** Point the numeric X/Y fields describe: the center, or the lower-left corner. */
export function anchorCoords(place: JobPlacement, anchor: PlaceAnchor): Point2 {
  if (anchor === "center") return { x: place.centerX, y: place.centerY };
  return designPointToArm(0, 0, place);
}

/** Move the design so the chosen anchor lands on X/Y. Size and rotation stay. */
export function placeFromAnchor(place: JobPlacement, anchor: PlaceAnchor, x: number, y: number): JobPlacement {
  if (anchor === "center") return { ...place, centerX: x, centerY: y };
  const rad = (place.rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const lx = -place.widthMm / 2;
  const ly = -place.heightMm / 2;
  return {
    ...place,
    centerX: x - (lx * cos - ly * sin),
    centerY: y - (lx * sin + ly * cos),
  };
}

/** Snap the center to a nearby target, otherwise to the grid when it is close. */
export function snapCenter(
  place: JobPlacement,
  targets: readonly Point2[],
  gridMm: number,
  thresholdMm: number,
): JobPlacement {
  for (const target of targets) {
    if (Math.hypot(place.centerX - target.x, place.centerY - target.y) <= thresholdMm) {
      return { ...place, centerX: target.x, centerY: target.y };
    }
  }
  if (!(gridMm > 0) || !(thresholdMm > 0)) return place;
  const sx = Math.round(place.centerX / gridMm) * gridMm;
  const sy = Math.round(place.centerY / gridMm) * gridMm;
  return {
    ...place,
    centerX: Math.abs(place.centerX - sx) <= thresholdMm ? sx : place.centerX,
    centerY: Math.abs(place.centerY - sy) <= thresholdMm ? sy : place.centerY,
  };
}
