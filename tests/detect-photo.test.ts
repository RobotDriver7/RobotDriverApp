import { describe, expect, it } from "vitest";
import { detectMat, detectWorkpieceOnMat } from "../src/lib/mat";
import { MAT_INCH_MM, renderPhotoMat, type SynthMatOptions } from "../src/lib/mat-synth";
import { encodeJpeg } from "../src/lib/jpeg-encode";
import { mockCameraJpeg } from "../src/lib/mock-jpeg";

const COLORS = {
  wood: [196, 154, 104] as [number, number, number],
  white: [236, 232, 224] as [number, number, number],
  dark: [42, 40, 38] as [number, number, number],
};

function angleDelta(a: number, b: number, period: number): number {
  let delta = Math.abs(a - b) % period;
  if (delta > period / 2) delta = period - delta;
  return delta;
}

function expectedCenter(item: { kind: string; xIn: number; yIn: number; wIn: number; hIn: number; angleDeg: number }) {
  const cx = (item.xIn + item.wIn / 2) * MAT_INCH_MM;
  const cy = (item.yIn + item.hIn / 2) * MAT_INCH_MM;
  if (item.kind !== "triangle") return { x: cx, y: cy };
  // The renderer places the apex at local (0, -h/2). The centroid sits one third of the way toward the base.
  const hh = (item.hIn * MAT_INCH_MM) / 2;
  const rad = (item.angleDeg * Math.PI) / 180;
  const lx = 0;
  const ly = hh / 3;
  return {
    x: cx + lx * Math.cos(rad) + ly * Math.sin(rad),
    y: cy - lx * Math.sin(rad) + ly * Math.cos(rad),
  };
}

function expectedTriangleAngle(item: { angleDeg: number }): number {
  const rad = (item.angleDeg * Math.PI) / 180;
  // Apex local (0, -h/2) after the same rotation the renderer uses.
  const dx = -Math.sin(rad);
  const dy = -Math.cos(rad);
  return (Math.atan2(dy, dx) * 180) / Math.PI;
}

function detect(options: SynthMatOptions) {
  const image = renderPhotoMat(options);
  const mat = detectMat(image);
  expect(mat, "mat").not.toBeNull();
  const piece = detectWorkpieceOnMat(image, mat!);
  expect(piece, "workpiece").not.toBeNull();
  return piece!;
}

describe("mock photo workpiece detection", () => {
  it("encodes the procedural mock photo as a JPEG", () => {
    const jpeg = mockCameraJpeg();
    expect(jpeg[0]).toBe(0xff);
    expect(jpeg[1]).toBe(0xd8);
    expect(jpeg[jpeg.length - 2]).toBe(0xff);
    expect(jpeg[jpeg.length - 1]).toBe(0xd9);
    expect(jpeg.length).toBeGreaterThan(2000);
    expect(encodeJpeg(renderPhotoMat(), 70).length).toBeGreaterThan(2000);
  }, 20000);

  const cases: {
    name: string;
    kind: "square" | "rectangle" | "circle" | "oval" | "triangle";
    color: [number, number, number];
    xIn: number;
    yIn: number;
    wIn: number;
    hIn: number;
    angleDeg: number;
  }[] = [
    { name: "wood square", kind: "square", color: COLORS.wood, xIn: 2.4, yIn: 1.7, wIn: 3, hIn: 3, angleDeg: 12 },
    { name: "white rectangle", kind: "rectangle", color: COLORS.white, xIn: 1.4, yIn: 2.2, wIn: 3.4, hIn: 1.8, angleDeg: -18 },
    { name: "dark circle", kind: "circle", color: COLORS.dark, xIn: 3.1, yIn: 1.6, wIn: 2.4, hIn: 2.4, angleDeg: 0 },
    { name: "wood oval", kind: "oval", color: COLORS.wood, xIn: 2.2, yIn: 1.5, wIn: 3.2, hIn: 1.8, angleDeg: 28 },
    { name: "white triangle", kind: "triangle", color: COLORS.white, xIn: 2.6, yIn: 1.8, wIn: 2.6, hIn: 2.4, angleDeg: 20 },
    { name: "dark square near the corner", kind: "square", color: COLORS.dark, xIn: 0.45, yIn: 3.2, wIn: 2.2, hIn: 2.2, angleDeg: 33 },
  ];

  for (const item of cases) {
    it(`finds a ${item.name}`, () => {
      const piece = detect({
        rotationDeg: 8,
        perspective: 0.22,
        workpiece: item,
      });
      expect(piece.shape.kind).toBe(item.kind);
      const expected = expectedCenter(item);
      expect(Math.hypot(piece.centerMatMm.x - expected.x, piece.centerMatMm.y - expected.y)).toBeLessThan(8);
      if (item.kind !== "circle") {
        const period = item.kind === "triangle" ? 180 : 90;
        // The renderer turns a positive piece angle into a negative mat-space edge angle.
        const want = item.kind === "triangle" ? expectedTriangleAngle(item) : -item.angleDeg;
        expect(angleDelta(piece.angleDeg, want, period)).toBeLessThan(18);
      }
      expect(piece.confidence).toBeGreaterThan(0.45);
    });
  }
});
