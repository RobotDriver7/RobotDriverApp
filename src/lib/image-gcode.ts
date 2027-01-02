import { laserDialect, laserOnCommand, LASER_ARM_COMMAND, LASER_DISARM_COMMAND, LASER_OFF_COMMAND, type PowerScale } from "./laser";
import { designPointToArm, type JobPlacement } from "./placement";

export interface RasterOptions {
  placement: JobPlacement;
  power: number;
  scale: PowerScale;
  feed: number;
  travelFeed: number;
  z: number;
  threshold: number;
  /** Contrast from -100 to 100. Zero leaves the photo unchanged. */
  contrast?: number;
  /** Gamma above 1 darkens midtones. 1 leaves the photo unchanged. */
  gamma?: number;
  /** Unsharp amount from 0 to 2. */
  sharpen?: number;
  /** Extra travel past each burned segment, in millimeters, so the ends stay dark. */
  overscanMm?: number;
  mode: "threshold" | "dither" | "grayscale";
  /** Raster line spacing in millimeters. */
  lineIntervalMm?: number;
  /** Scan direction in degrees. Zero keeps the usual left-to-right rows. */
  scanAngleDeg?: number;
  /** Alternate scan direction on each row. Default true. */
  bidirectional?: boolean;
  passes?: number;
  /** Optional Z drop after each pass, in millimeters. */
  zStepMm?: number;
}

export interface Polyline {
  points: { x: number; y: number }[];
  /** Laser power percent for this stroke, when the job varies power. */
  power?: number;
}

function fmt(value: number): string {
  return value.toFixed(2);
}

/** Contrast, gamma, and sharpen, returned as opaque gray pixels for tracing and preview. */
export function tonePhotoPixels(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  options: { contrast?: number; gamma?: number; sharpen?: number },
): Uint8ClampedArray {
  const gray = new Float32Array(width * height);
  const contrast = Math.max(-100, Math.min(100, options.contrast ?? 0));
  const factor = contrast ? (259 * (contrast + 255)) / (255 * (259 - contrast)) : 1;
  for (let i = 0; i < width * height; i++) {
    const o = i * 4;
    const alpha = pixels[o + 3]! / 255;
    let value = (0.299 * pixels[o]! + 0.587 * pixels[o + 1]! + 0.114 * pixels[o + 2]!) * alpha + 255 * (1 - alpha);
    if (contrast) value = Math.max(0, Math.min(255, factor * (value - 128) + 128));
    const gamma = options.gamma && options.gamma > 0 ? options.gamma : 1;
    if (gamma !== 1) value = 255 * Math.pow(Math.max(0, value) / 255, gamma);
    gray[i] = value;
  }
  const sharpen = Math.max(0, Math.min(2, options.sharpen ?? 0));
  if (sharpen) {
    const copy = Float32Array.from(gray);
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const i = y * width + x;
        const blur = (copy[i - 1]! + copy[i + 1]! + copy[i - width]! + copy[i + width]!) / 4;
        gray[i] = Math.max(0, Math.min(255, copy[i]! + (copy[i]! - blur) * sharpen));
      }
    }
  }
  const out = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < gray.length; i++) {
    const value = Math.max(0, Math.min(255, Math.round(gray[i]!)));
    out[i * 4] = value;
    out[i * 4 + 1] = value;
    out[i * 4 + 2] = value;
    out[i * 4 + 3] = 255;
  }
  return out;
}

export function polylinesToGcode(
  lines: readonly Polyline[],
  placement: JobPlacement,
  options: {
    power: number;
    scale: PowerScale;
    feed: number;
    travelFeed: number;
    z: number;
    designWidth: number;
    designHeight: number;
    passes?: number;
    zStepMm?: number;
  },
): string {
  const passes = Math.max(1, Math.min(8, Math.round(options.passes ?? 1)));
  const zStep = Math.max(0, options.zStepMm ?? 0);
  const out = [
    "; Generated laser outline",
    "G21",
    "G90",
    ...(laserDialect() === "huenit" ? [LASER_ARM_COMMAND] : []),
    LASER_OFF_COMMAND,
    `G0 Z${fmt(options.z)} F${options.travelFeed}`,
  ];
  for (let pass = 0; pass < passes; pass++) {
    out.push(`; PASS ${pass + 1}/${passes}`);
    const z = options.z - pass * zStep;
    out.push(`G0 Z${fmt(z)} F${options.travelFeed}`);
    for (const line of lines) {
      if (line.points.length < 2) continue;
      const start = designPointToArm(
        (line.points[0]!.x / options.designWidth) * placement.widthMm,
        (line.points[0]!.y / options.designHeight) * placement.heightMm,
        placement,
      );
      out.push(`G0 X${fmt(start.x)} Y${fmt(start.y)} F${options.travelFeed}`);
      out.push(laserOnCommand(options.power, options.scale));
      for (let i = 1; i < line.points.length; i++) {
        const point = designPointToArm(
          (line.points[i]!.x / options.designWidth) * placement.widthMm,
          (line.points[i]!.y / options.designHeight) * placement.heightMm,
          placement,
        );
        out.push(`G1 X${fmt(point.x)} Y${fmt(point.y)} F${options.feed}`);
      }
      out.push(LASER_OFF_COMMAND);
    }
  }
  out.push(LASER_OFF_COMMAND);
  if (laserDialect() === "huenit") out.push(LASER_DISARM_COMMAND);
  return out.join("\n") + "\n";
}

export function rasterToGcode(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  options: RasterOptions,
): string {
  const gray = new Float32Array(width * height);
  const contrast = Math.max(-100, Math.min(100, options.contrast ?? 0));
  const factor = contrast ? (259 * (contrast + 255)) / (255 * (259 - contrast)) : 1;
  for (let i = 0; i < width * height; i++) {
    const o = i * 4;
    const alpha = pixels[o + 3]! / 255;
    let value = (0.299 * pixels[o]! + 0.587 * pixels[o + 1]! + 0.114 * pixels[o + 2]!) * alpha + 255 * (1 - alpha);
    if (contrast) value = Math.max(0, Math.min(255, factor * (value - 128) + 128));
    const gamma = options.gamma && options.gamma > 0 ? options.gamma : 1;
    if (gamma !== 1) value = 255 * Math.pow(Math.max(0, value) / 255, gamma);
    gray[i] = value;
  }
  const sharpen = Math.max(0, Math.min(2, options.sharpen ?? 0));
  if (sharpen) {
    const copy = Float32Array.from(gray);
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const i = y * width + x;
        const blur = (copy[i - 1]! + copy[i + 1]! + copy[i - width]! + copy[i + width]!) / 4;
        gray[i] = Math.max(0, Math.min(255, copy[i]! + (copy[i]! - blur) * sharpen));
      }
    }
  }

  const ink = new Uint8Array(width * height);
  if (options.mode === "dither") {
    const work = Float32Array.from(gray);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        const old = work[i]!;
        const next = old < options.threshold ? 0 : 255;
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
  } else {
    for (let i = 0; i < gray.length; i++) ink[i] = gray[i]! < options.threshold ? 1 : 0;
  }

  const interval = options.lineIntervalMm && options.lineIntervalMm > 0 ? options.lineIntervalMm : options.placement.heightMm / Math.max(1, height);
  const lineCount = Math.max(1, Math.min(800, Math.round(options.placement.heightMm / interval)));
  const passes = Math.max(1, Math.min(8, Math.round(options.passes ?? 1)));
  const zStep = Math.max(0, options.zStepMm ?? 0);
  const out = [
    "; Generated laser raster",
    "G21",
    "G90",
    ...(laserDialect() === "huenit" ? [LASER_ARM_COMMAND] : []),
    LASER_OFF_COMMAND,
    `G0 Z${options.z.toFixed(2)} F${options.travelFeed}`,
  ];

  for (let pass = 0; pass < passes; pass++) {
    out.push(`; PASS ${pass + 1}/${passes}`);
    out.push(`G0 Z${(options.z - pass * zStep).toFixed(2)} F${options.travelFeed}`);
    const angled = Math.abs(options.scanAngleDeg ?? 0) > 0.5;
    if (angled) {
      burnAngledRaster(out, gray, ink, width, height, options, interval);
      continue;
    }
    for (let line = 0; line < lineCount; line++) {
      const row = lineCount === 1 ? 0 : line / (lineCount - 1);
      const y = Math.min(height - 1, Math.round(row * (height - 1)));
      let x = 0;
      const leftToRight = options.bidirectional === false ? true : line % 2 === 0;
      const xs = leftToRight ? [...Array(width).keys()] : [...Array(width).keys()].reverse();
      while (x < xs.length) {
        if (options.mode === "grayscale") {
          while (x < xs.length && gray[y * width + xs[x]!]! > 245) x++;
          if (x >= xs.length) break;
          const startX = xs[x]!;
          const darkness = 1 - gray[y * width + startX]! / 255;
          while (x < xs.length && Math.abs(1 - gray[y * width + xs[x]!]! / 255 - darkness) < 0.08 && gray[y * width + xs[x]!]! <= 245) x++;
          const endX = xs[x - 1]!;
          const a = designPointToArm((startX / Math.max(1, width - 1)) * options.placement.widthMm, (1 - row) * options.placement.heightMm, options.placement);
          const b = designPointToArm((endX / Math.max(1, width - 1)) * options.placement.widthMm, (1 - row) * options.placement.heightMm, options.placement);
          const shadeOverscan = Math.max(0, options.overscanMm ?? 0);
          const shadeSpan = Math.hypot(b.x - a.x, b.y - a.y) || 1;
          const shadeOx = ((b.x - a.x) / shadeSpan) * shadeOverscan;
          const shadeOy = ((b.y - a.y) / shadeSpan) * shadeOverscan;
          out.push(`G0 X${(a.x - shadeOx).toFixed(2)} Y${(a.y - shadeOy).toFixed(2)} F${options.travelFeed}`);
          out.push(laserOnCommand(options.power * Math.max(0.05, darkness), options.scale));
          out.push(`G1 X${(b.x + shadeOx).toFixed(2)} Y${(b.y + shadeOy).toFixed(2)} F${options.feed}`);
          out.push(LASER_OFF_COMMAND);
          continue;
        }
        while (x < xs.length && !ink[y * width + xs[x]!]) x++;
        if (x >= xs.length) break;
        const startX = xs[x]!;
        while (x < xs.length && ink[y * width + xs[x]!]) x++;
        const endX = xs[x - 1]!;
        const a = designPointToArm(
          (startX / Math.max(1, width - 1)) * options.placement.widthMm,
          (1 - row) * options.placement.heightMm,
          options.placement,
        );
        const b = designPointToArm(
          (endX / Math.max(1, width - 1)) * options.placement.widthMm,
          (1 - row) * options.placement.heightMm,
          options.placement,
        );
        const overscan = Math.max(0, options.overscanMm ?? 0);
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const span = Math.hypot(dx, dy) || 1;
        const ox = (dx / span) * overscan;
        const oy = (dy / span) * overscan;
        out.push(`G0 X${(a.x - ox).toFixed(2)} Y${(a.y - oy).toFixed(2)} F${options.travelFeed}`);
        out.push(laserOnCommand(options.power, options.scale));
        out.push(`G1 X${(b.x + ox).toFixed(2)} Y${(b.y + oy).toFixed(2)} F${options.feed}`);
        out.push(LASER_OFF_COMMAND);
      }
    }
  }
  out.push(LASER_OFF_COMMAND);
  if (laserDialect() === "huenit") out.push(LASER_DISARM_COMMAND);
  return out.join("\n") + "\n";
}

function sampleGray(gray: Float32Array, width: number, height: number, x: number, y: number): number {
  const ix = Math.max(0, Math.min(width - 1, Math.round(x)));
  const iy = Math.max(0, Math.min(height - 1, Math.round(y)));
  return gray[iy * width + ix]!;
}

/** Scan the photo along a rotated line so fill angle is not limited to horizontal rows. */
function burnAngledRaster(
  out: string[],
  gray: Float32Array,
  ink: Uint8Array,
  width: number,
  height: number,
  options: RasterOptions,
  interval: number,
): void {
  const rad = ((options.scanAngleDeg ?? 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const w = options.placement.widthMm;
  const h = options.placement.heightMm;
  const corners = [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: h },
    { x: 0, y: h },
  ].map((point) => ({ x: point.x * cos + point.y * sin, y: -point.x * sin + point.y * cos }));
  const minV = Math.min(...corners.map((point) => point.y));
  const maxV = Math.max(...corners.map((point) => point.y));
  const minU = Math.min(...corners.map((point) => point.x));
  const maxU = Math.max(...corners.map((point) => point.x));
  const overscan = Math.max(0, options.overscanMm ?? 0);
  let row = 0;
  for (let v = minV + interval / 2; v < maxV; v += interval) {
    const reverse = options.bidirectional !== false && row % 2 === 1;
    const steps = Math.max(2, Math.ceil((maxU - minU) / Math.max(0.2, w / Math.max(1, width))));
    let burning = false;
    let startU = 0;
    const flush = (endU: number) => {
      if (!burning) return;
      const aU = reverse ? endU : startU;
      const bU = reverse ? startU : endU;
      const ax = aU * cos - v * sin;
      const ay = aU * sin + v * cos;
      const bx = bU * cos - v * sin;
      const by = bU * sin + v * cos;
      const a = designPointToArm(ax, ay, options.placement);
      const b = designPointToArm(bx, by, options.placement);
      const span = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const ox = ((b.x - a.x) / span) * overscan;
      const oy = ((b.y - a.y) / span) * overscan;
      out.push(`G0 X${(a.x - ox).toFixed(2)} Y${(a.y - oy).toFixed(2)} F${options.travelFeed}`);
      out.push(laserOnCommand(options.power, options.scale));
      out.push(`G1 X${(b.x + ox).toFixed(2)} Y${(b.y + oy).toFixed(2)} F${options.feed}`);
      out.push(LASER_OFF_COMMAND);
      burning = false;
    };
    for (let step = 0; step <= steps; step++) {
      const u = minU + ((maxU - minU) * step) / steps;
      const dx = u * cos - v * sin;
      const dy = u * sin + v * cos;
      const inside = dx >= 0 && dy >= 0 && dx <= w && dy <= h;
      const px = (dx / Math.max(0.001, w)) * (width - 1);
      const py = (1 - dy / Math.max(0.001, h)) * (height - 1);
      const dark = inside && (options.mode === "grayscale" ? sampleGray(gray, width, height, px, py) < 245 : ink[Math.round(py) * width + Math.round(px)] === 1);
      if (dark && !burning) {
        burning = true;
        startU = u;
      } else if (!dark && burning) {
        flush(u);
      }
    }
    if (burning) flush(maxU);
    row += 1;
  }
}

export function frameGcode(
  corners: readonly { x: number; y: number }[],
  options: { z: number; feed: number; minimalPower: boolean; power: number; scale: PowerScale; pointerS?: number },
): string {
  if (corners.length < 2) return "";
  const lines = [
    "G21",
    "G90",
    ...(laserDialect() === "huenit" ? [LASER_ARM_COMMAND] : []),
    LASER_OFF_COMMAND,
    `G0 Z${options.z.toFixed(2)} F${options.feed}`,
  ];
  const first = corners[0]!;
  lines.push(`G0 X${first.x.toFixed(2)} Y${first.y.toFixed(2)} F${options.feed}`);
  if (options.pointerS && options.pointerS > 0 && laserDialect() === "huenit") {
    lines.push(`M1601 S${Math.round(options.pointerS)}`);
  } else if (options.minimalPower) {
    lines.push(laserOnCommand(Math.min(options.power, 0.02), options.scale));
  }
  for (let i = 1; i <= corners.length; i++) {
    const point = corners[i % corners.length]!;
    lines.push(`G1 X${point.x.toFixed(2)} Y${point.y.toFixed(2)} F${options.feed}`);
  }
  lines.push(LASER_OFF_COMMAND);
  if (laserDialect() === "huenit") lines.push(LASER_DISARM_COMMAND);
  return lines.join("\n") + "\n";
}

/** Very small SVG subset: path M/L/H/V/Z, plus rect, line, polyline, polygon, circle. */
export function svgToPolylines(svg: string): { lines: Polyline[]; width: number; height: number } {
  const width = Number(svg.match(/\bwidth="([\d.]+)/)?.[1] ?? svg.match(/viewBox="[\d.\s-]+ [\d.\s-]+ ([\d.]+)/)?.[1] ?? 100);
  const height = Number(svg.match(/\bheight="([\d.]+)/)?.[1] ?? 100);
  const lines: Polyline[] = [];

  for (const match of svg.matchAll(/<rect\b([^>]*)\/?>/gi)) {
    const attrs = match[1] ?? "";
    const x = numAttr(attrs, "x");
    const y = numAttr(attrs, "y");
    const w = numAttr(attrs, "width");
    const h = numAttr(attrs, "height");
    lines.push({ points: [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }, { x, y }] });
  }
  for (const match of svg.matchAll(/<line\b([^>]*)\/?>/gi)) {
    const attrs = match[1] ?? "";
    lines.push({
      points: [
        { x: numAttr(attrs, "x1"), y: numAttr(attrs, "y1") },
        { x: numAttr(attrs, "x2"), y: numAttr(attrs, "y2") },
      ],
    });
  }
  for (const match of svg.matchAll(/<(polyline|polygon)\b([^>]*)\/?>/gi)) {
    const raw = match[2]?.match(/points="([^"]+)"/)?.[1] ?? "";
    const nums = raw.trim().split(/[\s,]+/).map(Number).filter(Number.isFinite);
    const points = [];
    for (let i = 0; i + 1 < nums.length; i += 2) points.push({ x: nums[i]!, y: nums[i + 1]! });
    if (match[1]?.toLowerCase() === "polygon" && points[0]) points.push({ ...points[0] });
    if (points.length >= 2) lines.push({ points });
  }
  for (const match of svg.matchAll(/<circle\b([^>]*)\/?>/gi)) {
    const attrs = match[1] ?? "";
    const cx = numAttr(attrs, "cx");
    const cy = numAttr(attrs, "cy");
    const r = numAttr(attrs, "r");
    const points = [];
    for (let i = 0; i <= 32; i++) {
      const a = (i / 32) * Math.PI * 2;
      points.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
    }
    lines.push({ points });
  }
  for (const match of svg.matchAll(/<path\b[^>]*\bd="([^"]+)"/gi)) {
    lines.push(...parsePath(match[1] ?? ""));
  }
  return { lines, width: width || 100, height: height || 100 };
}

function numAttr(attrs: string, name: string): number {
  const match = attrs.match(new RegExp(`\\b${name}="([^"]+)"`));
  return match ? Number(match[1]) || 0 : 0;
}

function parsePath(d: string): Polyline[] {
  const tokens = d.match(/[MmLlHhVvZz]|-?\d*\.?\d+(?:e[-+]?\d+)?/g) ?? [];
  const lines: Polyline[] = [];
  let current: { x: number; y: number }[] = [];
  let x = 0;
  let y = 0;
  let i = 0;
  let cmd = "";
  const read = () => Number(tokens[i++]);
  while (i < tokens.length) {
    const token = tokens[i]!;
    if (/^[MmLlHhVvZz]$/.test(token)) {
      cmd = token;
      i++;
    }
    if (cmd === "M" || cmd === "m") {
      if (current.length > 1) lines.push({ points: current });
      const nx = read();
      const ny = read();
      x = cmd === "m" ? x + nx : nx;
      y = cmd === "m" ? y + ny : ny;
      current = [{ x, y }];
      cmd = cmd === "m" ? "l" : "L";
    } else if (cmd === "L" || cmd === "l") {
      const nx = read();
      const ny = read();
      x = cmd === "l" ? x + nx : nx;
      y = cmd === "l" ? y + ny : ny;
      current.push({ x, y });
    } else if (cmd === "H" || cmd === "h") {
      const nx = read();
      x = cmd === "h" ? x + nx : nx;
      current.push({ x, y });
    } else if (cmd === "V" || cmd === "v") {
      const ny = read();
      y = cmd === "v" ? y + ny : ny;
      current.push({ x, y });
    } else if (cmd === "Z" || cmd === "z") {
      if (current[0]) current.push({ ...current[0] });
      if (current.length > 1) lines.push({ points: current });
      current = [];
      cmd = "";
    } else {
      i++;
    }
  }
  if (current.length > 1) lines.push({ points: current });
  return lines;
}
