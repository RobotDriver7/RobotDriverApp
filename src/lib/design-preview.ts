import { parseGcode } from "./gcode";
import type { Polyline } from "./image-gcode";
import { traceOutline, traceSketch } from "./trace";

export const IMAGE_OPEN_ERROR = "That picture could not be opened. Try another photo or file.";
export const EMPTY_TEXT_PROMPT = "Type the text to engrave.";
export const EMPTY_QR_PROMPT = "Enter the words or link for the QR code.";
export const NO_DESIGN_PROMPT = "Choose a photo, text, shape, or QR code.";

export type PhotoStyle = "outline" | "sketch" | "dither" | "grayscale" | "threshold";

export interface RgbaBuffer {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

export function mmToInches(mm: number): number {
  return mm / 25.4;
}

export function formatAboutDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 45) return "under a minute";
  const minutes = Math.max(1, Math.round(seconds / 60));
  return minutes === 1 ? "about 1 min" : `about ${minutes} min`;
}

export function readyStatus(widthMm: number, heightMm: number, seconds: number): string {
  const width = mmToInches(Math.max(0, widthMm)).toFixed(1);
  const height = mmToInches(Math.max(0, heightMm)).toFixed(1);
  return `Ready: ${width} × ${height} in, ${formatAboutDuration(seconds)}`;
}

export function readyStatusWithLines(widthMm: number, heightMm: number, seconds: number, lines: number): string {
  return `${readyStatus(widthMm, heightMm, seconds)}, ${lines} line${lines === 1 ? "" : "s"}`;
}

export function emptyDesignPrompt(kind: "text" | "qr"): string {
  return kind === "text" ? EMPTY_TEXT_PROMPT : EMPTY_QR_PROMPT;
}

export function designTextReady(value: string): boolean {
  return value.trim().length > 0;
}

/** Contrast from -100 to 100, applied around mid gray. */
export function applyContrast(value: number, contrast: number): number {
  const amount = Math.max(-100, Math.min(100, contrast));
  if (!amount) return value;
  const factor = (259 * (amount + 255)) / (255 * (259 - amount));
  return Math.max(0, Math.min(255, factor * (value - 128) + 128));
}

export function grayValue(pixels: Uint8ClampedArray, index: number, contrast = 0): number {
  const offset = index * 4;
  const alpha = pixels[offset + 3]! / 255;
  const value = (0.299 * pixels[offset]! + 0.587 * pixels[offset + 1]! + 0.114 * pixels[offset + 2]!) * alpha + 255 * (1 - alpha);
  return applyContrast(value, contrast);
}

export function convertPhotoPreview(
  image: RgbaBuffer,
  style: PhotoStyle,
  threshold = 140,
  contrast = 0,
): RgbaBuffer {
  const { width, height } = image;
  const data = new Uint8ClampedArray(width * height * 4);
  const gray = new Float32Array(width * height);
  for (let i = 0; i < width * height; i++) gray[i] = grayValue(image.data, i, contrast);

  if (style === "outline" || style === "sketch") {
    const lines = style === "sketch"
      ? traceSketch(image.data, width, height, threshold, contrast)
      : traceOutline(image.data, width, height, threshold, contrast);
    for (let i = 0; i < width * height; i++) {
      const o = i * 4;
      data[o] = 255;
      data[o + 1] = 255;
      data[o + 2] = 255;
      data[o + 3] = 255;
    }
    for (const line of lines) {
      for (const point of line.points) {
        const x = Math.max(0, Math.min(width - 1, Math.round(point.x)));
        const y = Math.max(0, Math.min(height - 1, Math.round(point.y)));
        const o = (y * width + x) * 4;
        data[o] = 32;
        data[o + 1] = 28;
        data[o + 2] = 22;
      }
    }
    return { data, width, height };
  }

  const ink = new Uint8Array(width * height);
  if (style === "dither") {
    const work = Float32Array.from(gray);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        const old = work[i]!;
        const next = old < threshold ? 0 : 255;
        ink[i] = next === 0 ? 1 : 0;
        const err = old - next;
        if (x + 1 < width) work[i + 1]! += (err * 7) / 16;
        if (y + 1 < height) {
          if (x > 0) work[i + width - 1]! += (err * 3) / 16;
          work[i + width]! += (err * 5) / 16;
          if (x + 1 < width) work[i + width + 1]! += (err * 1) / 16;
        }
      }
    }
  }

  for (let i = 0; i < width * height; i++) {
    const o = i * 4;
    let value = gray[i]!;
    if (style === "threshold") value = gray[i]! < threshold ? 0 : 255;
    if (style === "dither") value = ink[i] ? 0 : 255;
    data[o] = value;
    data[o + 1] = value;
    data[o + 2] = value;
    data[o + 3] = 255;
  }
  return { data, width, height };
}

export function inkCount(image: RgbaBuffer): number {
  let count = 0;
  for (let i = 0; i < image.width * image.height; i++) {
    if (image.data[i * 4]! < 128) count += 1;
  }
  return count;
}

function axis(command: string, letter: string): number | null {
  const match = command.match(new RegExp(`(?:^|\\s)${letter}\\s*(-?\\d*\\.?\\d+)`, "i"));
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isFinite(value) ? value : null;
}

function laserTurnsOn(command: string): boolean {
  if (/^M3\b/i.test(command) || /^M03\b/i.test(command)) return true;
  const power = command.match(/^M1601\s+S(-?\d+)/i);
  return !!power && Number(power[1]) > 0;
}

function laserTurnsOff(command: string): boolean {
  return /^M5\b/i.test(command) || /^M05\b/i.test(command) || /^M1601\s+S0\b/i.test(command) || /^M1601\s+S-2\b/i.test(command);
}

/** Laser-on toolpaths from a job file, in the file's own XY units. */
export function gcodeBurnPaths(text: string): { lines: Polyline[]; width: number; height: number } {
  const commands = parseGcode(text).commands;
  const lines: Polyline[] = [];
  let x = 0;
  let y = 0;
  let laserOn = false;
  let powerPercent = 0;
  let current: { x: number; y: number }[] = [];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const note = (px: number, py: number) => {
    minX = Math.min(minX, px);
    minY = Math.min(minY, py);
    maxX = Math.max(maxX, px);
    maxY = Math.max(maxY, py);
  };

  const flush = () => {
    if (current.length >= 2) lines.push({ points: current, power: powerPercent || undefined });
    current = [];
  };

  for (const item of commands) {
    const command = item.command;
    const huenit = command.match(/^M1601\s+S(-?\d+)/i);
    const marlin = command.match(/^M0?3\b.*?S(-?\d+(?:\.\d+)?)/i);
    if (huenit) {
      const raw = Number(huenit[1]);
      if (raw > 0) powerPercent = Math.round(raw / 10);
    } else if (marlin) {
      const raw = Number(marlin[1]);
      if (raw > 0) powerPercent = raw > 100 ? Math.round(raw / 10) : Math.round(raw);
    }
    if (laserTurnsOn(command)) laserOn = true;
    if (laserTurnsOff(command)) {
      laserOn = false;
      flush();
    }
    const nx = axis(command, "X");
    const ny = axis(command, "Y");
    if (nx === null && ny === null) continue;
    const tx = nx ?? x;
    const ty = ny ?? y;
    const burn = laserOn && /^G0?1\b/i.test(command);
    if (burn) {
      if (!current.length) current.push({ x, y });
      current.push({ x: tx, y: ty });
      note(x, y);
      note(tx, ty);
    } else {
      flush();
    }
    x = tx;
    y = ty;
  }
  flush();

  if (!Number.isFinite(minX) || !Number.isFinite(minY)) {
    return { lines, width: 1, height: 1 };
  }
  const width = Math.max(1, maxX - minX);
  const height = Math.max(1, maxY - minY);
  return {
    lines: lines.map((line) => ({
      points: line.points.map((point) => ({ x: point.x - minX, y: point.y - minY })),
      power: line.power,
    })),
    width,
    height,
  };
}

export function estimatePolylineSeconds(
  lines: readonly Polyline[],
  designWidth: number,
  designHeight: number,
  placeWidthMm: number,
  placeHeightMm: number,
  feedMmPerMin: number,
): number {
  const sx = placeWidthMm / Math.max(1e-6, designWidth);
  const sy = placeHeightMm / Math.max(1e-6, designHeight);
  let length = 0;
  for (const line of lines) {
    for (let i = 1; i < line.points.length; i++) {
      const a = line.points[i - 1]!;
      const b = line.points[i]!;
      length += Math.hypot((b.x - a.x) * sx, (b.y - a.y) * sy);
    }
  }
  const feed = Math.max(1, feedMmPerMin);
  return (length / feed) * 60 + lines.length * 0.2;
}
