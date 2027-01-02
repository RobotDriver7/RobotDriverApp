import type { Polyline } from "./image-gcode";
import { laserDialect, laserOnCommand, LASER_ARM_COMMAND, LASER_DISARM_COMMAND, LASER_OFF_COMMAND, type PowerScale } from "./laser";
import { designPointToArm, type JobPlacement } from "./placement";
import { strokeTextPolylines } from "./stroke-font";

export const POWER_LADDER_LINES = 20;
export const POWER_LADDER_LINE_MM = 25.4;
export const POWER_LADDER_GAP_MM = 2.54;
export const POWER_LADDER_SPEED_MM_MIN = 1200;
export const POWER_LADDER_MARGIN_MM = 3;
export const POWER_LADDER_LABEL_MM = 2.2;
export const POWER_LADDER_LABEL_POWER = 12;
export const POWER_LADDER_LABELS = [5, 25, 50, 75, 100] as const;

export interface PowerLadderLine {
  index: number;
  powerPercent: number;
  x: number;
  y0: number;
  y1: number;
}

function fmt(value: number): string {
  return value.toFixed(2);
}

export function powerLadderPowers(): number[] {
  return Array.from({ length: POWER_LADDER_LINES }, (_, index) => (index + 1) * 5);
}

export function powerLadderSize(): { widthMm: number; heightMm: number } {
  return {
    widthMm: POWER_LADDER_MARGIN_MM * 2 + (POWER_LADDER_LINES - 1) * POWER_LADDER_GAP_MM,
    heightMm: POWER_LADDER_MARGIN_MM * 2 + POWER_LADDER_LINE_MM + POWER_LADDER_LABEL_MM + 1.6,
  };
}

export function powerLadderLines(): PowerLadderLine[] {
  const y0 = POWER_LADDER_MARGIN_MM + POWER_LADDER_LABEL_MM + 1.6;
  return powerLadderPowers().map((powerPercent, index) => ({
    index: index + 1,
    powerPercent,
    x: POWER_LADDER_MARGIN_MM + index * POWER_LADDER_GAP_MM,
    y0,
    y1: y0 + POWER_LADDER_LINE_MM,
  }));
}

export function powerLadderPreviewLines(): Polyline[] {
  const lines: Polyline[] = powerLadderLines().map((line) => ({
    points: [
      { x: line.x, y: line.y0 },
      { x: line.x, y: line.y1 },
    ],
    power: line.powerPercent,
  }));
  for (const mark of POWER_LADDER_LABELS) {
    const line = powerLadderLines()[mark / 5 - 1];
    if (!line) continue;
    const text = strokeTextPolylines(String(mark), POWER_LADDER_LABEL_MM);
    const originX = line.x - text.width / 2;
    for (const stroke of text.lines) {
      lines.push({
        points: stroke.points.map((point) => ({ x: originX + point.x, y: POWER_LADDER_MARGIN_MM + point.y })),
        power: POWER_LADDER_LABEL_POWER,
      });
    }
  }
  return lines;
}

export function powerLadderLegend(): string {
  return "5% to 100% left to right, step 5%. Each line is 1 in, spaced 0.100 in.";
}

export function powerLadderGcode(
  place: JobPlacement,
  options: { scale: PowerScale; travelFeed: number; z: number; speedMmMin?: number },
): string {
  const size = powerLadderSize();
  const speed = options.speedMmMin ?? POWER_LADDER_SPEED_MM_MIN;
  const toArm = (x: number, y: number) => designPointToArm(
    (x / size.widthMm) * place.widthMm,
    (y / size.heightMm) * place.heightMm,
    place,
  );
  const out = [
    "; Power test ladder. 20 lines, 5% to 100%. Laser off during travel.",
    "G21",
    "G90",
    ...(laserDialect() === "huenit" ? [LASER_ARM_COMMAND] : []),
    LASER_OFF_COMMAND,
    `G0 Z${fmt(options.z)} F${options.travelFeed}`,
  ];
  for (const line of powerLadderLines()) {
    const start = toArm(line.x, line.y0);
    const end = toArm(line.x, line.y1);
    out.push(`; LINE ${line.index} ${line.powerPercent}%`);
    out.push(LASER_OFF_COMMAND);
    out.push(`G0 X${fmt(start.x)} Y${fmt(start.y)} F${options.travelFeed}`);
    out.push(laserOnCommand(line.powerPercent / 100, options.scale));
    out.push(`G1 X${fmt(end.x)} Y${fmt(end.y)} F${speed}`);
    out.push(LASER_OFF_COMMAND);
  }
  for (const mark of POWER_LADDER_LABELS) {
    const line = powerLadderLines()[mark / 5 - 1];
    if (!line) continue;
    const text = strokeTextPolylines(String(mark), POWER_LADDER_LABEL_MM);
    const originX = line.x - text.width / 2;
    out.push(`; LABEL ${mark}`);
    for (const stroke of text.lines) {
      if (stroke.points.length < 2) continue;
      const first = toArm(originX + stroke.points[0]!.x, POWER_LADDER_MARGIN_MM + stroke.points[0]!.y);
      out.push(LASER_OFF_COMMAND);
      out.push(`G0 X${fmt(first.x)} Y${fmt(first.y)} F${options.travelFeed}`);
      out.push(laserOnCommand(POWER_LADDER_LABEL_POWER / 100, options.scale));
      for (let i = 1; i < stroke.points.length; i++) {
        const point = toArm(originX + stroke.points[i]!.x, POWER_LADDER_MARGIN_MM + stroke.points[i]!.y);
        out.push(`G1 X${fmt(point.x)} Y${fmt(point.y)} F${speed}`);
      }
      out.push(LASER_OFF_COMMAND);
    }
  }
  out.push(LASER_OFF_COMMAND);
  if (laserDialect() === "huenit") out.push(LASER_DISARM_COMMAND);
  return `${out.join("\n")}\n`;
}
