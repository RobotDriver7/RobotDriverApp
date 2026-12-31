import type { Polyline } from "./image-gcode";

export interface DesignMask {
  width: number;
  height: number;
  /** 0 is untouched, 1 is fully marked. */
  values: Float32Array;
}

export function emptyMask(width: number, height: number): DesignMask {
  return { width, height, values: new Float32Array(width * height) };
}

export function maskFromImage(data: Uint8ClampedArray, width: number, height: number, outW = 160, outH = 120): DesignMask {
  const mask = emptyMask(outW, outH);
  for (let y = 0; y < outH; y++) {
    for (let x = 0; x < outW; x++) {
      const sx = Math.min(width - 1, Math.floor((x + 0.5) * width / outW));
      const sy = Math.min(height - 1, Math.floor((y + 0.5) * height / outH));
      const i = (sy * width + sx) * 4;
      const luma = (data[i]! * 0.3 + data[i + 1]! * 0.59 + data[i + 2]! * 0.11) / 255;
      const alpha = data[i + 3]! / 255;
      mask.values[y * outW + x] = alpha * (1 - luma);
    }
  }
  return mask;
}

export function maskFromLines(lines: readonly Polyline[], width: number, height: number, outW = 160, outH = 120): DesignMask {
  const mask = emptyMask(outW, outH);
  const sx = outW / Math.max(1, width);
  const sy = outH / Math.max(1, height);
  const radius = Math.max(1.6, Math.min(outW, outH) * 0.016);
  for (const line of lines) {
    for (let i = 1; i < line.points.length; i++) {
      const a = line.points[i - 1]!;
      const b = line.points[i]!;
      stampLine(mask, a.x * sx, (height - a.y) * sy, b.x * sx, (height - b.y) * sy, radius, 1);
    }
  }
  return mask;
}

export function sampleMask(outW = 160, outH = 120): DesignMask {
  const mask = emptyMask(outW, outH);
  const cx = outW * 0.5;
  const cy = outH * 0.52;
  for (let y = 0; y < outH; y++) {
    for (let x = 0; x < outW; x++) {
      const dx = (x - cx) / (outW * 0.28);
      const dy = (y - cy) / (outH * 0.32);
      const heart = (dx * dx + dy * dy - 1) ** 3 - dx * dx * dy * dy * dy;
      if (heart < 0) mask.values[y * outW + x] = 1;
    }
  }
  return mask;
}

export function stampLine(mask: DesignMask, x0: number, y0: number, x1: number, y1: number, radius: number, amount: number): void {
  const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    stampDot(mask, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, radius, amount);
  }
}

function stampDot(mask: DesignMask, cx: number, cy: number, radius: number, amount: number): void {
  const minX = Math.max(0, Math.floor(cx - radius));
  const maxX = Math.min(mask.width - 1, Math.ceil(cx + radius));
  const minY = Math.max(0, Math.floor(cy - radius));
  const maxY = Math.min(mask.height - 1, Math.ceil(cy + radius));
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const d = Math.hypot(x - cx, y - cy);
      if (d > radius) continue;
      const falloff = 1 - d / radius;
      const i = y * mask.width + x;
      mask.values[i] = Math.min(1, mask.values[i]! + amount * falloff);
    }
  }
}

export function maskCoverage(mask: DesignMask): number {
  let sum = 0;
  for (const value of mask.values) sum += value;
  return sum / Math.max(1, mask.values.length);
}

/** Turn a thin outline into a filled shape so a plate or stamp has a solid body. */
export function fillMask(mask: DesignMask): DesignMask {
  if (maskCoverage(mask) > 0.16) return mask;
  const filled = emptyMask(mask.width, mask.height);
  const exterior = new Uint8Array(mask.values.length);
  const stack: number[] = [];
  const markExterior = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= mask.width || y >= mask.height) return;
    const i = y * mask.width + x;
    if (exterior[i] || mask.values[i]! > 0.28) return;
    exterior[i] = 1;
    stack.push(i);
  };
  for (let x = 0; x < mask.width; x++) {
    markExterior(x, 0);
    markExterior(x, mask.height - 1);
  }
  for (let y = 0; y < mask.height; y++) {
    markExterior(0, y);
    markExterior(mask.width - 1, y);
  }
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % mask.width;
    const y = Math.floor(i / mask.width);
    markExterior(x + 1, y);
    markExterior(x - 1, y);
    markExterior(x, y + 1);
    markExterior(x, y - 1);
  }
  for (let i = 0; i < mask.values.length; i++) {
    filled.values[i] = exterior[i] ? 0 : 1;
  }
  return maskCoverage(filled) > maskCoverage(mask) ? filled : mask;
}
