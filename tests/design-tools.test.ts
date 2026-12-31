import { describe, expect, it } from "vitest";
import { dxfToPolylines } from "../src/lib/dxf";
import { arcTextPolylines, arrayPolylines, loadProject, offsetClosedPolylines, saveProject } from "../src/lib/design-tools";
import { rasterToGcode } from "../src/lib/image-gcode";
import { setLaserDialect } from "../src/lib/laser";

describe("design tools", () => {
  it("reads a DXF line and a closed polyline", () => {
    const dxf = ["0", "LINE", "10", "0", "20", "0", "11", "10", "21", "0", "0", "LWPOLYLINE", "70", "1", "10", "0", "20", "0", "10", "4", "20", "0", "10", "4", "20", "3", "0", "EOF"].join("\n");
    const drawing = dxfToPolylines(dxf);
    expect(drawing.lines).toHaveLength(2);
    expect(drawing.width).toBeCloseTo(10, 5);
    expect(drawing.lines[1]!.points[0]).toEqual(drawing.lines[1]!.points.at(-1));
  });

  it("repeats a drawing in a grid and bends text onto an arc", () => {
    const square = [{ points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }, { x: 0, y: 0 }] }];
    const grid = arrayPolylines(square, 2, 2, 2);
    expect(grid.lines).toHaveLength(4);
    expect(grid.width).toBeCloseTo(22, 5);
    const arc = arcTextPolylines("HI", 8, 40);
    expect(arc.lines.length).toBeGreaterThan(2);
    expect(arc.width).toBeGreaterThan(8);
  });

  it("offsets a closed cut and saves a project", () => {
    const square = [{ points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }, { x: 0, y: 0 }] }];
    const grown = offsetClosedPolylines(square, 1);
    const xs = grown[0]!.points.map((point) => point.x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(10);
    const store = new Map<string, string>();
    const memory = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => { store.set(key, value); },
    } as Storage;
    saveProject({ name: "star", savedAt: 1, sourceKind: "svg", sourceName: "star", sourceText: "star", lines: square, width: 10, height: 10 }, memory);
    expect(loadProject(memory)?.name).toBe("star");
  });

  it("adds overscan and gamma to a raster job", () => {
    setLaserDialect("huenit");
    const pixels = new Uint8ClampedArray(4 * 4 * 4);
    for (let i = 0; i < pixels.length; i += 4) {
      pixels[i] = 0;
      pixels[i + 1] = 0;
      pixels[i + 2] = 0;
      pixels[i + 3] = 255;
    }
    const gcode = rasterToGcode(pixels, 4, 4, {
      placement: { centerX: 0, centerY: 180, widthMm: 8, heightMm: 8, rotationDeg: 0 },
      power: 0.4,
      scale: "s1000",
      feed: 1200,
      travelFeed: 3000,
      z: 1,
      threshold: 140,
      gamma: 1.4,
      sharpen: 0.5,
      overscanMm: 1,
      mode: "threshold",
      lineIntervalMm: 2,
    });
    expect(gcode).toMatch(/G1 X/);
    const travel = gcode.split("\n").find((line) => line.startsWith("G0 X"));
    const burn = gcode.split("\n").find((line) => line.startsWith("G1 X"));
    expect(travel).toBeTruthy();
    expect(burn).toBeTruthy();
    expect(travel).not.toEqual(burn);
  });
});
