import { canvasBounds, objectBounds, worldLines, type CanvasDoc, type CanvasObject } from "./canvas-doc";
import { polylinesToGcode, type Polyline } from "./image-gcode";
import type { PowerScale } from "./laser";
import type { JobPlacement } from "./placement";

function layerLines(object: CanvasObject, minX: number, minY: number): Polyline[] {
  return worldLines(object).map((line) => ({
    points: line.points.map((point) => ({ x: point.x - minX, y: point.y - minY })),
  }));
}

/** One G-code file with each canvas object burned at its own power, speed, and passes. */
export function canvasToGcode(
  doc: CanvasDoc,
  placement: JobPlacement,
  options: { scale: PowerScale; travelFeed: number; z: number; zStepMm: number },
): string {
  const box = canvasBounds(doc);
  const chunks: string[] = [];
  for (const object of doc.objects) {
    const lines = layerLines(object, box.minX, box.minY);
    if (!lines.length) continue;
    const body = polylinesToGcode(lines, placement, {
      power: Math.max(0.01, Math.min(1, object.powerPercent / 100)),
      scale: options.scale,
      feed: object.speedMmMin,
      travelFeed: options.travelFeed,
      z: options.z,
      designWidth: box.width,
      designHeight: box.height,
      passes: object.passes,
      zStepMm: options.zStepMm,
    });
    chunks.push(`; LAYER ${object.name} ${object.mode}`);
    chunks.push(body.trim());
  }
  return `${chunks.join("\n")}\n`;
}

export function objectJobBox(object: CanvasObject): ReturnType<typeof objectBounds> {
  return objectBounds(object);
}
