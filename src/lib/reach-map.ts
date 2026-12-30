import { radiusBandAt, sampleEnvelope } from "./envelope";
import { HOME_SAFE_POSE, type Pose } from "./protocol";

const WIDTH = 320;
const HEIGHT = 280;

function project(x: number, y: number): { x: number; y: number } {
  const scale = 0.32;
  return {
    x: WIDTH / 2 + x * scale,
    y: HEIGHT - 28 - y * scale,
  };
}

/** Top-down reach sector with a live pose dot. */
export function drawReachMap(
  canvas: HTMLCanvasElement,
  pose: Pose,
  estimated: boolean,
): void {
  if (canvas.width !== WIDTH || canvas.height !== HEIGHT) {
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.fillStyle = "#1c2822";
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  const samples = sampleEnvelope(pose.z, 4);
  if (samples.length > 1) {
    ctx.beginPath();
    samples.forEach((sample, index) => {
      const rad = (sample.azimuthDeg * Math.PI) / 180;
      const point = project(sample.outer * Math.sin(rad), sample.outer * Math.cos(rad));
      if (index === 0) ctx.moveTo(point.x, point.y);
      else ctx.lineTo(point.x, point.y);
    });
    for (let index = samples.length - 1; index >= 0; index--) {
      const sample = samples[index]!;
      const rad = (sample.azimuthDeg * Math.PI) / 180;
      const point = project(sample.inner * Math.sin(rad), sample.inner * Math.cos(rad));
      ctx.lineTo(point.x, point.y);
    }
    ctx.closePath();
    ctx.fillStyle = "rgba(226, 197, 106, 0.28)";
    ctx.fill();
    ctx.strokeStyle = "rgba(226, 197, 106, 0.9)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  const origin = project(0, 0);
  ctx.fillStyle = "#a7b0b8";
  ctx.beginPath();
  ctx.arc(origin.x, origin.y, 3, 0, Math.PI * 2);
  ctx.fill();

  const home = project(HOME_SAFE_POSE.x, HOME_SAFE_POSE.y);
  ctx.strokeStyle = "#8fd4a8";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(home.x - 4, home.y - 4, 8, 8);

  const band = radiusBandAt(pose.z);
  if (band) {
    ctx.fillStyle = "#f4f1ea";
    ctx.font = "600 11px sans-serif";
    ctx.fillText(`Z ${pose.z.toFixed(1)} reach ${band.inner.toFixed(1)}–${band.outer.toFixed(1)} mm`, 10, HEIGHT - 10);
  }

  const dot = project(pose.x, pose.y);
  ctx.fillStyle = estimated ? "#e2c56a" : "#8fd4a8";
  ctx.beginPath();
  ctx.arc(dot.x, dot.y, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#f4f1ea";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = "#f4f1ea";
  ctx.font = "600 12px sans-serif";
  ctx.fillText(estimated ? "Estimated position" : "Confirmed position", 10, 18);
}
