import { describe, expect, it } from "vitest";
import { fitDesignToCorners } from "../src/lib/corners";
import { fitDesignToShape } from "../src/lib/lineup";
import { angleDelta, detectWorkpieceShape, renderSyntheticShape, type ShapeKind } from "../src/lib/shape";

function rng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

const KINDS: Array<Exclude<ShapeKind, "unknown">> = ["triangle", "square", "rectangle", "circle", "oval"];

describe("workpiece shape lineup", () => {
  it("classifies each common shape across random rotations", () => {
    const random = rng(20261230);
    for (const kind of KINDS) {
      for (let i = 0; i < 8; i++) {
        const angleDeg = random() * 180;
        const image = renderSyntheticShape(kind, {
          angleDeg,
          cx: 118 + random() * 8,
          cy: 116 + random() * 8,
          size: 42 + random() * 8,
        });
        const found = detectWorkpieceShape(image);
        expect(found, `${kind} at ${angleDeg.toFixed(1)}°`).not.toBeNull();
        expect(found!.kind, `${kind} at ${angleDeg.toFixed(1)}° got ${found!.kind}`).toBe(kind);
        expect(found!.confidence).toBeGreaterThan(0.5);
        expect(Math.abs(found!.centroid.x - image.truth.cx)).toBeLessThan(4);
        expect(Math.abs(found!.centroid.y - image.truth.cy)).toBeLessThan(4);
        if (kind === "circle") {
          expect(found!.angleDeg).toBe(0);
          expect(found!.radius ?? 0).toBeGreaterThan(30);
        } else if (kind === "square") {
          expect(angleDelta(found!.angleDeg, angleDeg, 90)).toBeLessThan(8);
        } else if (kind === "triangle") {
          expect(angleDelta(found!.angleDeg, image.truth.angleDeg, 360)).toBeLessThan(12);
          expect(found!.incenter).not.toBeNull();
        } else {
          expect(angleDelta(found!.angleDeg, angleDeg, 180)).toBeLessThan(10);
        }
      }
    }
  });

  it("fits a design inside each shape with a margin and keeps aspect ratio", () => {
    for (const kind of KINDS) {
      const image = renderSyntheticShape(kind, { angleDeg: 27, size: 46 });
      const found = detectWorkpieceShape(image);
      expect(found?.kind).toBe(kind);
      const fitted = fitDesignToShape(found!, 40, 20, 4, kind === "triangle" ? "incenter" : "centroid");
      expect(fitted).not.toBeNull();
      expect(fitted!.widthMm / fitted!.heightMm).toBeCloseTo(2, 5);
      expect(fitted!.widthMm).toBeLessThan(found!.width);
      if (kind === "circle") expect(fitted!.rotationDeg).toBe(0);
    }
  });

  it("fits a design to four taught corners", () => {
    const fitted = fitDesignToCorners(
      [
        { x: 0, y: 0 },
        { x: 40, y: 0 },
        { x: 40, y: 20 },
        { x: 0, y: 20 },
      ],
      10,
      10,
      2,
    );
    expect(fitted).not.toBeNull();
    expect(fitted!.centerX).toBeCloseTo(20, 5);
    expect(fitted!.centerY).toBeCloseTo(10, 5);
    expect(fitted!.widthMm).toBeCloseTo(fitted!.heightMm, 5);
    expect(fitted!.widthMm).toBeLessThanOrEqual(16.1);
  });
});
