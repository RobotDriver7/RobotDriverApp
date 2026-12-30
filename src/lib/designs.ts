import type { Polyline } from "./image-gcode";
import { strokeTextPolylines } from "./stroke-font";
import { qrModules } from "./qr";

export function rectangleBorder(width: number, height: number): Polyline[] {
  return [{ points: [{ x: 0, y: 0 }, { x: width, y: 0 }, { x: width, y: height }, { x: 0, y: height }, { x: 0, y: 0 }] }];
}

export function circleOutline(diameter: number): Polyline[] {
  const r = diameter / 2;
  const points = [];
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    points.push({ x: r + Math.cos(a) * r, y: r + Math.sin(a) * r });
  }
  return [{ points }];
}

export function triangleOutline(size: number): Polyline[] {
  return [{ points: [{ x: size / 2, y: size }, { x: size, y: 0 }, { x: 0, y: 0 }, { x: size / 2, y: size }] }];
}

/** Filled QR modules, including a quiet zone, for raster engraving. */
export function qrRaster(text: string, scale = 8): { data: Uint8ClampedArray; width: number; height: number } {
  const modules = qrModules(text);
  const quiet = 2;
  const cells = modules.length + quiet * 2;
  const width = cells * scale;
  const height = cells * scale;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const mx = Math.floor(x / scale) - quiet;
      const my = Math.floor(y / scale) - quiet;
      const dark = my >= 0 && mx >= 0 && my < modules.length && mx < modules.length && modules[my]![mx];
      const value = dark ? 0 : 255;
      const i = (y * width + x) * 4;
      data[i] = value;
      data[i + 1] = value;
      data[i + 2] = value;
      data[i + 3] = 255;
    }
  }
  return { data, width, height };
}

export function qrPolylines(text: string, moduleMm = 1.2): { lines: Polyline[]; width: number; height: number } {
  const modules = qrModules(text);
  const lines: Polyline[] = [];
  for (let y = 0; y < modules.length; y++) {
    for (let x = 0; x < modules[y]!.length; x++) {
      if (!modules[y]![x]) continue;
      const x0 = x * moduleMm;
      const y0 = (modules.length - 1 - y) * moduleMm;
      lines.push({
        points: [
          { x: x0, y: y0 },
          { x: x0 + moduleMm, y: y0 },
          { x: x0 + moduleMm, y: y0 + moduleMm },
          { x: x0, y: y0 + moduleMm },
          { x: x0, y: y0 },
        ],
      });
    }
  }
  const size = modules.length * moduleMm;
  return { lines, width: size, height: size };
}

export function textDesign(text: string, sizeMm: number): { lines: Polyline[]; width: number; height: number } {
  return strokeTextPolylines(text, sizeMm);
}
