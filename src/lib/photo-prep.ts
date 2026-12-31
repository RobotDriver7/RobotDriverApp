import type { Point2 } from "./contour";

export interface RgbaBuffer {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

export interface PhotoCrop {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PhotoFrame {
  rotationDeg: number;
  crop: PhotoCrop;
}

export const FULL_CROP: PhotoCrop = { x: 0, y: 0, w: 1, h: 1 };

export function clampCrop(crop: PhotoCrop): PhotoCrop {
  const w = Math.min(1, Math.max(0.08, crop.w));
  const h = Math.min(1, Math.max(0.08, crop.h));
  return {
    x: Math.min(1 - w, Math.max(0, crop.x)),
    y: Math.min(1 - h, Math.max(0, crop.y)),
    w,
    h,
  };
}

export function rotateRgba(image: RgbaBuffer, rotationDeg: number): RgbaBuffer {
  const turns = ((Math.round(rotationDeg / 90) % 4) + 4) % 4;
  if (turns === 0) return image;
  const width = turns % 2 === 0 ? image.width : image.height;
  const height = turns % 2 === 0 ? image.height : image.width;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      let nx = x;
      let ny = y;
      if (turns === 1) {
        nx = image.height - 1 - y;
        ny = x;
      } else if (turns === 2) {
        nx = image.width - 1 - x;
        ny = image.height - 1 - y;
      } else {
        nx = y;
        ny = image.width - 1 - x;
      }
      const from = (y * image.width + x) * 4;
      const to = (ny * width + nx) * 4;
      data[to] = image.data[from]!;
      data[to + 1] = image.data[from + 1]!;
      data[to + 2] = image.data[from + 2]!;
      data[to + 3] = image.data[from + 3]!;
    }
  }
  return { data, width, height };
}

export function cropRgba(image: RgbaBuffer, crop: PhotoCrop): RgbaBuffer {
  const box = clampCrop(crop);
  const x0 = Math.max(0, Math.min(image.width - 1, Math.round(box.x * image.width)));
  const y0 = Math.max(0, Math.min(image.height - 1, Math.round(box.y * image.height)));
  const width = Math.max(1, Math.min(image.width - x0, Math.round(box.w * image.width)));
  const height = Math.max(1, Math.min(image.height - y0, Math.round(box.h * image.height)));
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    const from = ((y0 + y) * image.width + x0) * 4;
    data.set(image.data.subarray(from, from + width * 4), y * width * 4);
  }
  return { data, width, height };
}

export function preparePhoto(image: RgbaBuffer, frame: PhotoFrame): RgbaBuffer {
  return cropRgba(rotateRgba(image, frame.rotationDeg), frame.crop);
}

export function photoAspect(image: { width: number; height: number }): number {
  return image.width / Math.max(1, image.height);
}

export function sizeFromWidth(widthMm: number, aspect: number): { widthMm: number; heightMm: number } {
  const width = Math.max(8, widthMm);
  return { widthMm: width, heightMm: width / Math.max(0.05, aspect) };
}

export function sizeFromHeight(heightMm: number, aspect: number): { widthMm: number; heightMm: number } {
  const height = Math.max(8, heightMm);
  return { widthMm: height * Math.max(0.05, aspect), heightMm: height };
}

function grayAt(image: RgbaBuffer, x: number, y: number): number {
  const o = (y * image.width + x) * 4;
  const alpha = image.data[o + 3]! / 255;
  return (0.299 * image.data[o]! + 0.587 * image.data[o + 1]! + 0.114 * image.data[o + 2]!) * alpha + 255 * (1 - alpha);
}

/** Suggest a line style. Dither is never chosen automatically. */
export function suggestPhotoStyle(image: RgbaBuffer): "sketch" | "outline" | "threshold" {
  let dark = 0;
  let light = 0;
  let mid = 0;
  let edges = 0;
  const step = Math.max(1, Math.floor(Math.min(image.width, image.height) / 48));
  for (let y = 1; y < image.height - 1; y += step) {
    for (let x = 1; x < image.width - 1; x += step) {
      const value = grayAt(image, x, y);
      if (value < 70) dark += 1;
      else if (value > 190) light += 1;
      else mid += 1;
      const dx = Math.abs(grayAt(image, x + 1, y) - grayAt(image, x - 1, y));
      const dy = Math.abs(grayAt(image, x, y + 1) - grayAt(image, x, y - 1));
      if (dx + dy > 48) edges += 1;
    }
  }
  const samples = Math.max(1, dark + light + mid);
  const twoTone = (dark + light) / samples > 0.82 && mid / samples < 0.18;
  if (twoTone) return "threshold";
  if (edges / samples > 0.08) return "sketch";
  return "outline";
}

export function fitImageRect(
  image: { width: number; height: number },
  canvasWidth: number,
  canvasHeight: number,
  pad = 16,
): { x: number; y: number; w: number; h: number } {
  const scale = Math.min((canvasWidth - pad * 2) / Math.max(1, image.width), (canvasHeight - pad * 2) / Math.max(1, image.height));
  const w = image.width * scale;
  const h = image.height * scale;
  return { x: (canvasWidth - w) / 2, y: (canvasHeight - h) / 2, w, h };
}

export function canvasToNorm(
  canvasX: number,
  canvasY: number,
  rect: { x: number; y: number; w: number; h: number },
): Point2 {
  return {
    x: (canvasX - rect.x) / Math.max(1, rect.w),
    y: (canvasY - rect.y) / Math.max(1, rect.h),
  };
}

export function drawPhotoCrop(
  ctx: CanvasRenderingContext2D,
  image: RgbaBuffer,
  crop: PhotoCrop,
  canvasWidth: number,
  canvasHeight: number,
): { x: number; y: number; w: number; h: number } {
  ctx.fillStyle = "#1a1d22";
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);
  const rect = fitImageRect(image, canvasWidth, canvasHeight);
  const buffer = document.createElement("canvas");
  buffer.width = image.width;
  buffer.height = image.height;
  const imageData = buffer.getContext("2d")!.createImageData(image.width, image.height);
  imageData.data.set(image.data);
  buffer.getContext("2d")!.putImageData(imageData, 0, 0);
  ctx.drawImage(buffer, rect.x, rect.y, rect.w, rect.h);
  const box = clampCrop(crop);
  const x = rect.x + box.x * rect.w;
  const y = rect.y + box.y * rect.h;
  const w = box.w * rect.w;
  const h = box.h * rect.h;
  ctx.fillStyle = "rgba(8, 10, 12, 0.45)";
  ctx.fillRect(rect.x, rect.y, rect.w, y - rect.y);
  ctx.fillRect(rect.x, y + h, rect.w, rect.y + rect.h - (y + h));
  ctx.fillRect(rect.x, y, x - rect.x, h);
  ctx.fillRect(x + w, y, rect.x + rect.w - (x + w), h);
  ctx.strokeStyle = "#f4f1ea";
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, w, h);
  ctx.fillStyle = "#e2c56a";
  for (const [hx, hy] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]] as const) {
    ctx.beginPath();
    ctx.arc(hx, hy, 9, 0, Math.PI * 2);
    ctx.fill();
  }
  return rect;
}

export function cropHandleHit(crop: PhotoCrop, point: Point2, radius = 0.06): "move" | "nw" | "ne" | "sw" | "se" | null {
  const box = clampCrop(crop);
  const corners: Array<["nw" | "ne" | "sw" | "se", number, number]> = [
    ["nw", box.x, box.y],
    ["ne", box.x + box.w, box.y],
    ["sw", box.x, box.y + box.h],
    ["se", box.x + box.w, box.y + box.h],
  ];
  for (const [name, x, y] of corners) {
    if (Math.hypot(point.x - x, point.y - y) <= radius) return name;
  }
  if (point.x >= box.x && point.x <= box.x + box.w && point.y >= box.y && point.y <= box.y + box.h) return "move";
  return null;
}
