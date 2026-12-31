import { describe, expect, it } from "vitest";
import {
  clampCrop,
  cropRgba,
  photoAspect,
  preparePhoto,
  rotateRgba,
  sizeFromHeight,
  sizeFromWidth,
  suggestPhotoStyle,
} from "../src/lib/photo-prep";
import { traceOutline, traceSketch } from "../src/lib/trace";

function solid(width: number, height: number, value: number) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    data[i * 4] = value;
    data[i * 4 + 1] = value;
    data[i * 4 + 2] = value;
    data[i * 4 + 3] = 255;
  }
  return { data, width, height };
}

function withRect(width: number, height: number) {
  const image = solid(width, height, 240);
  for (let y = 6; y < 18; y++) {
    for (let x = 8; x < 22; x++) {
      const i = (y * width + x) * 4;
      image.data[i] = 20;
      image.data[i + 1] = 20;
      image.data[i + 2] = 20;
    }
  }
  return image;
}

describe("photo prep", () => {
  it("rotates and crops while keeping the aspect lock", () => {
    const image = withRect(32, 20);
    const turned = rotateRgba(image, 90);
    expect(turned.width).toBe(20);
    expect(turned.height).toBe(32);
    const cropped = cropRgba(turned, { x: 0.25, y: 0.25, w: 0.5, h: 0.5 });
    expect(cropped.width).toBeGreaterThan(4);
    expect(cropped.height).toBeGreaterThan(4);
    const prepared = preparePhoto(image, { rotationDeg: 90, crop: { x: 0, y: 0, w: 1, h: 1 } });
    expect(prepared.width).toBe(20);
    expect(photoAspect(prepared)).toBeCloseTo(20 / 32);
    expect(sizeFromWidth(40, 2)).toEqual({ widthMm: 40, heightMm: 20 });
    expect(sizeFromHeight(20, 2)).toEqual({ widthMm: 40, heightMm: 20 });
    expect(clampCrop({ x: -1, y: 2, w: 0.01, h: 4 }).w).toBeGreaterThanOrEqual(0.08);
  });

  it("never auto-selects dither", () => {
    const photo = withRect(40, 28);
    const style = suggestPhotoStyle(photo);
    expect(["sketch", "outline", "threshold"]).toContain(style);
    expect(style).not.toBe("dither");
  });

  it("drops speckles and keeps a clean outline or sketch", () => {
    const image = withRect(40, 28);
    image.data[0] = 0;
    image.data[1] = 0;
    image.data[2] = 0;
    const outline = traceOutline(image.data, image.width, image.height, 140, 0);
    const sketch = traceSketch(image.data, image.width, image.height, 140, 0);
    expect(outline.length).toBeGreaterThan(0);
    expect(sketch.length).toBeGreaterThan(0);
    expect(outline.every((line) => line.points.length >= 2)).toBe(true);
  });
});
