import type { PhotoStyle } from "./design-preview";

export interface StyleCard {
  value: PhotoStyle;
  name: string;
  tip: string;
}

export const PHOTO_STYLES: StyleCard[] = [
  { value: "sketch", name: "Sketch", tip: "Pencil-like edges for drawings and faces." },
  { value: "outline", name: "Line drawing", tip: "Best for logos and clean edges." },
  { value: "threshold", name: "Solid", tip: "Black and white fill for stamps and bold shapes." },
  { value: "grayscale", name: "Soft shading", tip: "Power changes with tone. Best on pale wood." },
  { value: "dither", name: "Shaded dots", tip: "Dots need fine detail and a slow speed." },
];

export const STYLE_HELP =
  "On this 2.5 W laser, Line drawing suits logos, text outlines, and leather or wood marks. Sketch suits pencil drawings. Solid suits stamps and high-contrast art. Soft shading suits photos on pale wood at a slower speed. Shaded dots can show photo tone, but only with fine detail and a slow speed. Start with Line drawing or Solid for most pictures.";

export function styleName(style: PhotoStyle): string {
  return PHOTO_STYLES.find((item) => item.value === style)?.name ?? style;
}
