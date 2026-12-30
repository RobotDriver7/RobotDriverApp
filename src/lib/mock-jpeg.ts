import { encodeJpeg } from "./jpeg-encode";
import { renderPhotoMat, type RgbaImage } from "./mat-synth";

let cached: Uint8Array | null = null;

function halfSize(image: RgbaImage): RgbaImage {
  const width = Math.max(8, Math.floor(image.width / 2));
  const height = Math.max(8, Math.floor(image.height / 2));
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const src = ((y * 2) * image.width + x * 2) * 4;
      const dst = (y * width + x) * 4;
      data[dst] = image.data[src]!;
      data[dst + 1] = image.data[src + 1]!;
      data[dst + 2] = image.data[src + 2]!;
      data[dst + 3] = 255;
    }
  }
  return { width, height, data };
}

/** Procedural mock camera JPEG: green mat, ruled grid, and a light wood square. */
export function mockCameraJpeg(): Uint8Array {
  if (!cached) cached = encodeJpeg(halfSize(renderPhotoMat()), 78);
  return cached;
}

export function mockPhotoImage() {
  return renderPhotoMat();
}
