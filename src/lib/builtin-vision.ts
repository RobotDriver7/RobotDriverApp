export interface VisionHit {
  label: string;
  confidence: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

function hueOf(r: number, g: number, b: number): { hue: number; sat: number; val: number } {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  let hue = 0;
  if (delta) {
    if (max === r) hue = ((g - b) / delta) % 6;
    else if (max === g) hue = (b - r) / delta + 2;
    else hue = (r - g) / delta + 4;
    hue *= 60;
    if (hue < 0) hue += 360;
  }
  return { hue, sat: max ? delta / max : 0, val: max / 255 };
}

function colorName(hue: number, sat: number, val: number): string {
  if (val < 0.18) return "dark";
  if (sat < 0.18) return val > 0.82 ? "white" : "gray";
  if (hue < 20 || hue >= 340) return "red";
  if (hue < 45) return "orange";
  if (hue < 70) return "yellow";
  if (hue < 160) return "green";
  if (hue < 200) return "cyan";
  if (hue < 260) return "blue";
  if (hue < 320) return "purple";
  return "red";
}

/** Find the strongest color region in an RGBA camera frame. */
export function trackColor(data: Uint8ClampedArray, width: number, height: number): VisionHit | null {
  const counts = new Map<string, { n: number; x: number; y: number; x2: number; y2: number }>();
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      const i = (y * width + x) * 4;
      const tone = hueOf(data[i]!, data[i + 1]!, data[i + 2]!);
      if (tone.sat < 0.28 || tone.val < 0.2) continue;
      const name = colorName(tone.hue, tone.sat, tone.val);
      const slot = counts.get(name) ?? { n: 0, x, y, x2: x, y2: y };
      slot.n += 1;
      slot.x = Math.min(slot.x, x);
      slot.y = Math.min(slot.y, y);
      slot.x2 = Math.max(slot.x2, x);
      slot.y2 = Math.max(slot.y2, y);
      counts.set(name, slot);
    }
  }
  let best: VisionHit | null = null;
  let bestCount = 0;
  const total = Math.max(1, (width * height) / 4);
  for (const [label, slot] of counts) {
    if (slot.n <= bestCount) continue;
    bestCount = slot.n;
    best = {
      label,
      confidence: Math.min(0.99, slot.n / total + 0.35),
      x: slot.x,
      y: slot.y,
      w: Math.max(4, slot.x2 - slot.x),
      h: Math.max(4, slot.y2 - slot.y),
    };
  }
  return bestCount > 12 ? best : null;
}

function skin(r: number, g: number, b: number): boolean {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return r > 80 && g > 30 && b > 15 && r > g && r > b && max - min > 12 && Math.abs(r - g) > 12;
}

/** Find a face-like region in an RGBA camera frame. Works without a trained model. */
export function detectFace(data: Uint8ClampedArray, width: number, height: number): VisionHit | null {
  let minX = width;
  let minY = height;
  let maxX = 0;
  let maxY = 0;
  let hits = 0;
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      const i = (y * width + x) * 4;
      if (!skin(data[i]!, data[i + 1]!, data[i + 2]!)) continue;
      hits += 1;
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
  }
  if (hits < 30) return null;
  const w = maxX - minX;
  const h = maxY - minY;
  if (w < 16 || h < 16) return null;
  const ratio = w / Math.max(1, h);
  if (ratio < 0.45 || ratio > 1.6) return null;
  const coverage = hits / Math.max(1, (w * h) / 4);
  if (coverage < 0.18) return null;
  return {
    label: "face",
    confidence: Math.min(0.96, 0.45 + coverage),
    x: minX,
    y: minY,
    w,
    h,
  };
}
