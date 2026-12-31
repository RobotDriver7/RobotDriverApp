export type FilledFontId = "sans" | "serif" | "mono" | "display";

export const FILLED_FONTS: Record<FilledFontId, { label: string; family: string; file: string }> = {
  sans: { label: "Sans", family: "Huenit Sans", file: "/fonts/HuenitSans.ttf" },
  serif: { label: "Serif", family: "Huenit Serif", file: "/fonts/HuenitSerif.ttf" },
  mono: { label: "Mono", family: "Huenit Mono", file: "/fonts/HuenitMono.ttf" },
  display: { label: "Display", family: "Inter", file: "/fonts/Inter-SemiBold.ttf" },
};

export async function ensureFilledFonts(): Promise<void> {
  if (typeof document === "undefined" || !("fonts" in document)) return;
  await Promise.all(
    Object.values(FILLED_FONTS).map(async (font) => {
      const face = new FontFace(font.family, `url(${font.file})`);
      await face.load();
      document.fonts.add(face);
    }),
  );
}

/** Rasterize filled text for photo-style engraving. */
export function renderFilledText(
  text: string,
  fontId: FilledFontId,
  sizePx = 96,
): { data: Uint8ClampedArray; width: number; height: number } {
  const font = FILLED_FONTS[fontId] ?? FILLED_FONTS.sans;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available.");
  ctx.font = `${sizePx}px "${font.family}", sans-serif`;
  const metrics = ctx.measureText(text || " ");
  const width = Math.max(8, Math.ceil(metrics.width + sizePx * 0.4));
  const height = Math.max(8, Math.ceil(sizePx * 1.4));
  canvas.width = width;
  canvas.height = height;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#000000";
  ctx.font = `${sizePx}px "${font.family}", sans-serif`;
  ctx.textBaseline = "middle";
  ctx.fillText(text || " ", sizePx * 0.2, height / 2);
  const image = ctx.getImageData(0, 0, width, height);
  return { data: image.data, width, height };
}
