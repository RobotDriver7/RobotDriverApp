import { describe, expect, it } from "vitest";
import { MockArmPort, mockCamShapeResult } from "../src/lib/mock-arm";
import { designShapeTemplate, templateCommandLines } from "../src/lib/shape-template";
import { matchShape } from "../src/lib/shape-match";
import {
  chunkThumbnail,
  encodeCamShape,
  liveViewSupported,
  parseCamShape,
} from "../src/lib/shape-link";

const square = [
  { points: [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 40 }, { x: 0, y: 40 }, { x: 0, y: 0 }] },
];

describe("shape auto-position", () => {
  it("builds a short template from the design file", () => {
    const template = designShapeTemplate(square, 40, 40);
    expect(template.kind).toBe("square");
    expect(template.points.length).toBeGreaterThanOrEqual(4);
    const lines = templateCommandLines(template);
    expect(lines[0]).toBe("M118 P0 CAMTPL B");
    expect(lines.every((line) => line.length <= 120)).toBe(true);
  });

  it("matches a rotated outline and rejects a different shape", () => {
    const template = designShapeTemplate(square, 40, 40);
    const turned = template.points.map((point) => ({ x: -point.y + 80, y: point.x + 20 }));
    const hit = matchShape(template, turned);
    expect(hit.score).toBeGreaterThan(0.62);
    const triangle = [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 20, y: 30 }];
    expect(matchShape(template, triangle).score).toBeLessThan(hit.score);
  });

  it("keeps the shape result compact enough for Bluetooth", () => {
    const line = encodeCamShape({
      confidence: 0.82,
      mode: "workpiece",
      centerPx: { x: 160, y: 120 },
      angleDeg: 12.5,
      scale: 1,
      cornersPx: [{ x: 40, y: 200 }, { x: 280, y: 200 }, { x: 280, y: 40 }, { x: 40, y: 40 }],
      widthPx: 70,
      heightPx: 50,
    });
    expect(line.length).toBeLessThanOrEqual(120);
    const parsed = parseCamShape(`M118 P0 ${line}`);
    expect(parsed?.mode).toBe("workpiece");
    expect(parsed?.centerPx).toEqual({ x: 160, y: 120 });
    expect(parsed?.cornersPx).toHaveLength(4);
    expect(parsed?.confidence).toBeCloseTo(0.82, 2);
  });

  it("turns live view on only when the measured link is fast enough", () => {
    expect(liveViewSupported(null)).toBe(false);
    expect(liveViewSupported({ bytes: 4000, ms: 2000 })).toBe(true);
    expect(liveViewSupported({ bytes: 4000, ms: 9000 })).toBe(false);
    expect(liveViewSupported({ bytes: 800, ms: 2000 })).toBe(false);
  });

  it("chunks an optional thumbnail for the slower link", () => {
    const lines = chunkThumbnail(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19]));
    expect(lines.length).toBeGreaterThan(2);
    expect(lines.every((line) => line.length <= 120)).toBe(true);
    expect(lines.at(-1)).toMatch(/^CAMTEND 19$/);
  });

  it("answers a mock shape request through the arm", async () => {
    const port = new MockArmPort("bridge");
    const lines: string[] = [];
    await port.start((chunk) => lines.push(new TextDecoder().decode(chunk)), () => undefined);
    const template = designShapeTemplate(square, 40, 40);
    for (const line of templateCommandLines(template)) {
      await port.write(new TextEncoder().encode(`${line}\n`));
    }
    await port.write(new TextEncoder().encode("M118 P0 CAMSHAPE\n"));
    await new Promise((resolve) => setTimeout(resolve, 20));
    const text = lines.join("");
    expect(text).toMatch(/CAMSH /);
    const parsed = parseCamShape(text.split("\n").find((line) => line.includes("CAMSH ")) ?? "");
    expect(parsed).not.toBeNull();
    expect(parsed!.cornersPx).toHaveLength(4);
    expect(mockCamShapeResult()?.confidence).toBeGreaterThan(0.4);
    await port.close();
  });
});
