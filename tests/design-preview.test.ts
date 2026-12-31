import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  EMPTY_QR_PROMPT,
  EMPTY_TEXT_PROMPT,
  IMAGE_OPEN_ERROR,
  convertPhotoPreview,
  designTextReady,
  emptyDesignPrompt,
  formatAboutDuration,
  gcodeBurnPaths,
  inkCount,
  readyStatus,
} from "../src/lib/design-preview";
import { textDesign } from "../src/lib/designs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

function samplePhoto(): { data: Uint8ClampedArray; width: number; height: number } {
  const width = 24;
  const height = 16;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const value = x < 8 ? 20 : x < 16 ? 120 : 230;
      data[i] = value;
      data[i + 1] = value;
      data[i + 2] = value;
      data[i + 3] = 255;
    }
  }
  return { data, width, height };
}

describe("design screen", () => {
  it("does not ship a default HUENIT text or QR engraving", () => {
    expect(html).not.toMatch(/id="design-text"[^>]*value="HUENIT"/);
    expect(html).not.toMatch(/id="qr-text"[^>]*value="HUENIT"/);
    expect(html).not.toMatch(/More design choices/);
    expect(html).toMatch(/id="design-preview"/);
    expect(html).toMatch(/id="text-editor"/);
    expect(html).toMatch(/id="shape-editor"/);
    expect(html).toMatch(/id="qr-editor"/);
    expect(html).toMatch(/id="photo-editor"/);
    expect(html).toMatch(/data-seg="raster-mode"/);
    expect(html).toMatch(/id="photo-threshold"/);
    expect(html).toMatch(/id="photo-contrast"/);
    expect(html).toMatch(/id="photo-camera"/);
    expect(html).toMatch(/id="photo-gallery"/);
    expect(html).toMatch(/id="photo-crop"/);
    expect(html).toMatch(/data-value="sketch"/);
    expect(html).toMatch(/id="preview-zoom"/);
    expect(html).toMatch(/Shaded dots burn as dots/);
    expect(html).toMatch(/Line drawing/);
    expect(html).toMatch(/Soft shading/);
    expect(html).toMatch(/id="photo-style-cards"/);
  });

  it("asks for text or QR content instead of inventing a default", () => {
    expect(designTextReady("")).toBe(false);
    expect(designTextReady("   ")).toBe(false);
    expect(designTextReady("Oak")).toBe(true);
    expect(emptyDesignPrompt("text")).toBe(EMPTY_TEXT_PROMPT);
    expect(emptyDesignPrompt("qr")).toBe(EMPTY_QR_PROMPT);
    expect(EMPTY_TEXT_PROMPT).not.toMatch(/HUENIT/);
    expect(EMPTY_QR_PROMPT).not.toMatch(/HUENIT/);
    expect(textDesign("Oak", 8).lines.length).toBeGreaterThan(0);
  });

  it("uses plain ready wording and a clear image error", () => {
    expect(readyStatus(81.28, 53.34, 240)).toBe("Ready: 3.2 × 2.1 in, about 4 min");
    expect(formatAboutDuration(20)).toBe("under a minute");
    expect(IMAGE_OPEN_ERROR).toMatch(/could not be opened/);
  });

  it("changes the photo preview when the conversion style changes", () => {
    const photo = samplePhoto();
    const outline = convertPhotoPreview(photo, "outline", 140, 0);
    const sketch = convertPhotoPreview(photo, "sketch", 140, 0);
    const dither = convertPhotoPreview(photo, "dither", 140, 0);
    expect(inkCount(sketch)).toBeGreaterThan(0);
    const gray = convertPhotoPreview(photo, "grayscale", 140, 0);
    const threshold = convertPhotoPreview(photo, "threshold", 140, 0);
    expect(inkCount(threshold)).toBeGreaterThan(inkCount(outline));
    expect(inkCount(dither)).not.toBe(inkCount(threshold));
    expect(gray.data[0]).not.toBe(threshold.data[0]);
    const lighter = convertPhotoPreview(photo, "threshold", 100, 0);
    expect(inkCount(threshold)).toBeGreaterThan(inkCount(lighter));
  });

  it("renders laser-on toolpaths from a job file", () => {
    const paths = gcodeBurnPaths("G21\nG90\nM1601 S-1\nG0 X0 Y0\nM1601 S400\nG1 X10 Y0\nG1 X10 Y5\nM1601 S0\n");
    expect(paths.lines.length).toBe(1);
    expect(paths.width).toBeCloseTo(10);
    expect(paths.height).toBeCloseTo(5);
  });
});
