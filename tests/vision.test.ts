import { describe, expect, it } from "vitest";
import { fitHomography, applyHomography } from "../src/lib/calibration";
import { detectWorkpieceBorder } from "../src/lib/contour";
import { JpegAssembler } from "../src/lib/jpeg";
import { svgToPolylines } from "../src/lib/image-gcode";

describe("vision helpers", () => {
  it("extracts a JPEG frame from a byte stream", () => {
    const assembler = new JpegAssembler();
    const frames = assembler.push(Uint8Array.from([0, 0xff, 0xd8, 1, 2, 0xff, 0xd9, 9]));
    expect(frames).toHaveLength(1);
    expect(Array.from(frames[0]!)).toEqual([0xff, 0xd8, 1, 2, 0xff, 0xd9]);
  });

  it("maps a calibrated rectangle", () => {
    const map = fitHomography([
      { pixel: { x: 0, y: 0 }, arm: { x: 0, y: 0 } },
      { pixel: { x: 10, y: 0 }, arm: { x: 20, y: 0 } },
      { pixel: { x: 10, y: 10 }, arm: { x: 20, y: 20 } },
      { pixel: { x: 0, y: 10 }, arm: { x: 0, y: 20 } },
    ]);
    expect(map).not.toBeNull();
    const point = applyHomography(map!, { x: 5, y: 5 });
    expect(point?.x).toBeCloseTo(10, 5);
    expect(point?.y).toBeCloseTo(10, 5);
  });

  it("finds a dark workpiece border", () => {
    const width = 40;
    const height = 40;
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const inside = x > 8 && x < 30 && y > 8 && y < 30;
        const i = (y * width + x) * 4;
        const value = inside ? 20 : 220;
        data[i] = value;
        data[i + 1] = value;
        data[i + 2] = value;
        data[i + 3] = 255;
      }
    }
    const border = detectWorkpieceBorder(data, width, height);
    expect(border).not.toBeNull();
    expect(border!.points.length).toBeGreaterThan(3);
  });

  it("reads a simple SVG rectangle", () => {
    const svg = svgToPolylines('<svg width="10" height="10"><rect x="1" y="1" width="4" height="3"/></svg>');
    expect(svg.lines).toHaveLength(1);
    expect(svg.lines[0]!.points.length).toBeGreaterThan(3);
  });
});
