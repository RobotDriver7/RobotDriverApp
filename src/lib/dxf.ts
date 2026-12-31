import type { Polyline } from "./image-gcode";

interface DxfPair {
  code: number;
  value: string;
}

function pairs(text: string): DxfPair[] {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  const out: DxfPair[] = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = Number(lines[i]!.trim());
    if (!Number.isFinite(code)) continue;
    out.push({ code, value: lines[i + 1]!.trim() });
  }
  return out;
}

function arcPoints(cx: number, cy: number, radius: number, startDeg: number, endDeg: number): { x: number; y: number }[] {
  let sweep = endDeg - startDeg;
  while (sweep <= 0) sweep += 360;
  const steps = Math.max(8, Math.ceil(sweep / 8));
  const points = [];
  for (let i = 0; i <= steps; i++) {
    const angle = ((startDeg + (sweep * i) / steps) * Math.PI) / 180;
    points.push({ x: cx + Math.cos(angle) * radius, y: cy + Math.sin(angle) * radius });
  }
  return points;
}

/** Read LINE, CIRCLE, ARC, and LWPOLYLINE entities from a DXF drawing. */
export function dxfToPolylines(text: string): { lines: Polyline[]; width: number; height: number } {
  const rows = pairs(text);
  const lines: Polyline[] = [];
  for (let i = 0; i < rows.length; i++) {
    if (rows[i]!.code !== 0) continue;
    const kind = rows[i]!.value.toUpperCase();
    const fields = new Map<number, string[]>();
    let j = i + 1;
    while (j < rows.length && rows[j]!.code !== 0) {
      const list = fields.get(rows[j]!.code) ?? [];
      list.push(rows[j]!.value);
      fields.set(rows[j]!.code, list);
      j += 1;
    }
    const num = (code: number, fallback = 0) => Number(fields.get(code)?.[0] ?? fallback);
    if (kind === "LINE") {
      lines.push({ points: [{ x: num(10), y: num(20) }, { x: num(11), y: num(21) }] });
    } else if (kind === "CIRCLE") {
      lines.push({ points: arcPoints(num(10), num(20), num(40), 0, 360) });
    } else if (kind === "ARC") {
      lines.push({ points: arcPoints(num(10), num(20), num(40), num(50), num(51)) });
    } else if (kind === "LWPOLYLINE") {
      const xs = fields.get(10) ?? [];
      const ys = fields.get(20) ?? [];
      const points = xs.map((x, index) => ({ x: Number(x), y: Number(ys[index] ?? 0) }));
      const closed = (num(70) & 1) === 1;
      if (closed && points.length) points.push({ ...points[0]! });
      if (points.length > 1) lines.push({ points });
    }
    i = j - 1;
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const line of lines) {
    for (const point of line.points) {
      minX = Math.min(minX, point.x);
      minY = Math.min(minY, point.y);
      maxX = Math.max(maxX, point.x);
      maxY = Math.max(maxY, point.y);
    }
  }
  if (!lines.length) return { lines, width: 0, height: 0 };
  for (const line of lines) {
    for (const point of line.points) {
      point.x -= minX;
      point.y -= minY;
    }
  }
  return { lines, width: Math.max(1, maxX - minX), height: Math.max(1, maxY - minY) };
}
