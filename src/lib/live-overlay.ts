import type { Point2 } from "./contour";
import { armToCameraPixel, type CameraModel, type CapturePose } from "./mat-locate";
import { matMmToArm, type MatPose } from "./mat-pose";
import { designPointToArm, placementCorners, type JobPlacement } from "./placement";
import type { Polyline } from "./image-gcode";

export interface LiveOverlayInput {
  model: CameraModel | null;
  pose: CapturePose;
  matPose: MatPose | null;
  placement: JobPlacement | null;
  designLines: readonly Polyline[] | null;
  designSize: { width: number; height: number } | null;
  workpiece: readonly Point2[] | null;
}

function project(points: readonly Point2[], input: LiveOverlayInput): Point2[] {
  if (!input.model) return [];
  const out: Point2[] = [];
  for (const point of points) {
    const pixel = armToCameraPixel(point, input.model, input.pose);
    if (pixel) out.push(pixel);
  }
  return out;
}

function stroke(ctx: CanvasRenderingContext2D, points: readonly Point2[], color: string, width: number, close = false): void {
  if (points.length < 2) return;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(points[0]!.x, points[0]!.y);
  for (const point of points.slice(1)) ctx.lineTo(point.x, point.y);
  if (close) ctx.closePath();
  ctx.stroke();
}

/** Draw the mat grid, burn bounds, and design on the live camera frame. */
export function drawLiveOverlay(ctx: CanvasRenderingContext2D, input: LiveOverlayInput): void {
  if (!input.model) return;
  if (input.matPose) {
    for (let inch = 0; inch <= 8; inch++) {
      const line = project([
        matMmToArm(input.matPose, { x: inch * 25.4, y: 0 }),
        matMmToArm(input.matPose, { x: inch * 25.4, y: 6 * 25.4 }),
      ], input);
      stroke(ctx, line, "rgba(180, 230, 190, 0.95)", 1.6);
    }
    for (let inch = 0; inch <= 6; inch++) {
      const line = project([
        matMmToArm(input.matPose, { x: 0, y: inch * 25.4 }),
        matMmToArm(input.matPose, { x: 8 * 25.4, y: inch * 25.4 }),
      ], input);
      stroke(ctx, line, "rgba(180, 230, 190, 0.95)", 1.6);
    }
  }
  if (input.workpiece && input.workpiece.length > 2) {
    stroke(ctx, project(input.workpiece, input), "#7dd3fc", 2, true);
  }
  if (input.placement) {
    const corners = project(placementCorners(input.placement), input);
    stroke(ctx, corners, "#e2c56a", 3, true);
    if (corners.length === 4) {
      const handle = corners[2]!;
      ctx.fillStyle = "#e2c56a";
      ctx.fillRect(handle.x - 9, handle.y - 9, 18, 18);
      const top = { x: (corners[2]!.x + corners[3]!.x) / 2, y: (corners[2]!.y + corners[3]!.y) / 2 };
      ctx.beginPath();
      ctx.arc(top.x, top.y - 18, 10, 0, Math.PI * 2);
      ctx.fill();
    }
    if (input.designLines && input.designSize) {
      ctx.strokeStyle = "#f4f1ea";
      ctx.lineWidth = 1.4;
      for (const line of input.designLines) {
        const pixels = project(line.points.map((point) => designPointToArm(
          (point.x / input.designSize!.width) * input.placement!.widthMm,
          (point.y / input.designSize!.height) * input.placement!.heightMm,
          input.placement!,
        )), input);
        stroke(ctx, pixels, "#f4f1ea", 1.4);
      }
    }
  }
}

export function liveHandleHit(
  pixel: Point2,
  input: LiveOverlayInput,
): "rotate" | "scale" | "move" | null {
  if (!input.model || !input.placement) return null;
  const corners = project(placementCorners(input.placement), input);
  if (corners.length < 4) return null;
  const scale = corners[2]!;
  if (Math.hypot(pixel.x - scale.x, pixel.y - scale.y) < 16) return "scale";
  const rotate = { x: (corners[2]!.x + corners[3]!.x) / 2, y: (corners[2]!.y + corners[3]!.y) / 2 - 16 };
  if (Math.hypot(pixel.x - rotate.x, pixel.y - rotate.y) < 16) return "rotate";
  const xs = corners.map((point) => point.x);
  const ys = corners.map((point) => point.y);
  if (pixel.x >= Math.min(...xs) - 8 && pixel.x <= Math.max(...xs) + 8 && pixel.y >= Math.min(...ys) - 8 && pixel.y <= Math.max(...ys) + 8) return "move";
  return null;
}
