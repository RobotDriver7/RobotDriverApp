import type { Point2 } from "./contour";
import { minAreaRect } from "./shape";
import type { JobPlacement } from "./placement";

/** Fit a design to four taught workpiece corners, keeping the design aspect ratio. */
export function fitDesignToCorners(
  corners: readonly Point2[],
  designWidth: number,
  designHeight: number,
  margin: number,
): JobPlacement | null {
  if (corners.length < 4 || designWidth <= 0 || designHeight <= 0) return null;
  const rect = minAreaRect(corners);
  if (!rect) return null;
  const availW = Math.max(1, rect.width - margin * 2);
  const availH = Math.max(1, rect.height - margin * 2);
  const rotationDeg = designWidth >= designHeight ? rect.angleDeg : rect.angleDeg + 90;
  const alignedW = designWidth >= designHeight ? availW : availH;
  const alignedH = designWidth >= designHeight ? availH : availW;
  const scale = Math.min(alignedW / designWidth, alignedH / designHeight);
  return {
    centerX: rect.center.x,
    centerY: rect.center.y,
    widthMm: designWidth * scale,
    heightMm: designHeight * scale,
    rotationDeg,
  };
}
