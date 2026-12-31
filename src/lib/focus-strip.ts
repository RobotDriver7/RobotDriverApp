import type { Point2 } from "./contour";
import { reachable } from "./envelope";
import type { Polyline } from "./image-gcode";
import { laserDialect, laserOnCommand, LASER_ARM_COMMAND, LASER_DISARM_COMMAND, LASER_OFF_COMMAND, type PowerScale } from "./laser";
import { MAT_HEIGHT_MM, MAT_WIDTH_MM } from "./mat-synth";
import { designPointToArm, type JobPlacement } from "./placement";
import { strokeTextPolylines } from "./stroke-font";

export const FOCUS_SQUARE_MM = 25.4;
export const LETTER_SHORT_MM = 8.5 * 25.4;
export const FOCUS_GAP_MM = 4;
export const FOCUS_MARGIN_MM = 4;

export type FocusVariable = "z" | "power" | "speed";

export interface FocusSquare {
  index: number;
  x: number;
  y: number;
  sizeMm: number;
  z: number;
  powerPercent: number;
  speedMmMin: number;
  label: string;
  burnLabel: string;
}

export interface FocusStripPlan {
  variable: FocusVariable;
  squares: FocusSquare[];
  widthMm: number;
  heightMm: number;
  skipped: number;
}

export interface FocusStripOptions {
  variable: FocusVariable;
  count: number;
  step: number;
  startOffset: number;
  focusZ: number;
  powerPercent: number;
  speedMmMin: number;
  gapMm?: number;
  burnLabels?: boolean;
  /** Design-space point to arm XY. Defaults to a sheet centered on the mat in front of the arm. */
  toArm?: (point: Point2) => Point2;
}

function fmt(value: number): string {
  return value.toFixed(2);
}

export function focusOffsets(count: number, step: number, startOffset: number): number[] {
  const n = Math.max(1, Math.min(8, Math.round(count)));
  const stride = Number.isFinite(step) && step !== 0 ? step : 1;
  return Array.from({ length: n }, (_, index) => startOffset + index * stride);
}

export function planFocusStrip(options: FocusStripOptions): FocusStripPlan {
  const gap = options.gapMm ?? FOCUS_GAP_MM;
  const sheetW = Math.min(LETTER_SHORT_MM, MAT_WIDTH_MM);
  const offsets = focusOffsets(options.count, options.step, options.startOffset);
  const squares: FocusSquare[] = [];
  let skipped = 0;
  const toArm = options.toArm ?? ((point: Point2) => ({
    x: point.x - sheetW / 2,
    y: 188 + point.y,
  }));
  offsets.forEach((offset, index) => {
    const x = FOCUS_MARGIN_MM + index * (FOCUS_SQUARE_MM + gap);
    const y = FOCUS_MARGIN_MM;
    const corners = [
      { x, y },
      { x: x + FOCUS_SQUARE_MM, y },
      { x: x + FOCUS_SQUARE_MM, y: y + FOCUS_SQUARE_MM },
      { x, y: y + FOCUS_SQUARE_MM },
    ];
    const z = options.variable === "z" ? options.focusZ + offset : options.focusZ;
    const power = options.variable === "power" ? options.powerPercent + offset : options.powerPercent;
    const speed = options.variable === "speed" ? options.speedMmMin + offset : options.speedMmMin;
    const fitsSheet = x + FOCUS_SQUARE_MM <= sheetW - FOCUS_MARGIN_MM && y + FOCUS_SQUARE_MM <= MAT_HEIGHT_MM - FOCUS_MARGIN_MM;
    const fitsReach = corners.every((corner) => {
      const arm = toArm(corner);
      return reachable(arm.x, arm.y, z);
    });
    if (!fitsSheet || !fitsReach || power < 1 || power > 100 || speed < 60 || speed > 6000) {
      skipped += 1;
      return;
    }
    const label = options.variable === "z"
      ? `Z ${offset > 0 ? "+" : ""}${offset}`
      : options.variable === "power"
        ? `${Math.round(power)}%`
        : `${Math.round(speed)}`;
    const burnLabel = options.variable === "z"
      ? `Z${offset}`
      : options.variable === "power"
        ? `${Math.round(power)}`
        : `${Math.round(speed)}`;
    squares.push({
      index: squares.length + 1,
      x,
      y,
      sizeMm: FOCUS_SQUARE_MM,
      z,
      powerPercent: Math.round(power),
      speedMmMin: Math.round(speed),
      label,
      burnLabel,
    });
  });
  const widthMm = squares.length
    ? squares[squares.length - 1]!.x + FOCUS_SQUARE_MM + FOCUS_MARGIN_MM
    : sheetW;
  return {
    variable: options.variable,
    squares,
    widthMm,
    heightMm: FOCUS_MARGIN_MM * 2 + FOCUS_SQUARE_MM + (options.burnLabels ? 8 : 0),
    skipped,
  };
}

export function focusStripLines(plan: FocusStripPlan, burnLabels: boolean): Polyline[] {
  const lines: Polyline[] = [];
  for (const square of plan.squares) {
    const s = square.sizeMm;
    lines.push({
      points: [
        { x: square.x, y: square.y },
        { x: square.x + s, y: square.y },
        { x: square.x + s, y: square.y + s },
        { x: square.x, y: square.y + s },
        { x: square.x, y: square.y },
      ],
    });
    if (!burnLabels) continue;
    const text = strokeTextPolylines(square.burnLabel, 3.2);
    for (const line of text.lines) {
      lines.push({
        points: line.points.map((point) => ({ x: square.x + point.x, y: square.y + s + 1.5 + point.y })),
      });
    }
  }
  return lines;
}

export function focusSquareGcode(
  square: FocusSquare,
  place: JobPlacement,
  plan: FocusStripPlan,
  options: { scale: PowerScale; travelFeed: number; burnLabels: boolean },
): string {
  const out = [
    `G0 Z${fmt(square.z)} F${options.travelFeed}`,
  ];
  const s = square.sizeMm;
  const corners = [
    { x: square.x, y: square.y },
    { x: square.x + s, y: square.y },
    { x: square.x + s, y: square.y + s },
    { x: square.x, y: square.y + s },
    { x: square.x, y: square.y },
  ].map((point) => designPointToArm(
    (point.x / plan.widthMm) * place.widthMm,
    (point.y / plan.heightMm) * place.heightMm,
    place,
  ));
  out.push(`G0 X${fmt(corners[0]!.x)} Y${fmt(corners[0]!.y)} F${options.travelFeed}`);
  out.push(laserOnCommand(square.powerPercent / 100, options.scale));
  for (let i = 1; i < corners.length; i++) {
    out.push(`G1 X${fmt(corners[i]!.x)} Y${fmt(corners[i]!.y)} F${square.speedMmMin}`);
  }
  out.push(LASER_OFF_COMMAND);
  if (options.burnLabels) {
    const text = strokeTextPolylines(square.burnLabel, 3.2);
    for (const line of text.lines) {
      if (line.points.length < 2) continue;
      const start = designPointToArm(
        ((square.x + line.points[0]!.x) / plan.widthMm) * place.widthMm,
        ((square.y + s + 1.5 + line.points[0]!.y) / plan.heightMm) * place.heightMm,
        place,
      );
      out.push(`G0 X${fmt(start.x)} Y${fmt(start.y)} F${options.travelFeed}`);
      out.push(laserOnCommand(Math.min(square.powerPercent, 18) / 100, options.scale));
      for (let i = 1; i < line.points.length; i++) {
        const point = designPointToArm(
          ((square.x + line.points[i]!.x) / plan.widthMm) * place.widthMm,
          ((square.y + s + 1.5 + line.points[i]!.y) / plan.heightMm) * place.heightMm,
          place,
        );
        out.push(`G1 X${fmt(point.x)} Y${fmt(point.y)} F${square.speedMmMin}`);
      }
      out.push(LASER_OFF_COMMAND);
    }
  }
  return out.join("\n");
}

export function focusStripGcode(
  plan: FocusStripPlan,
  place: JobPlacement,
  options: { scale: PowerScale; travelFeed: number; burnLabels: boolean },
): string {
  const out = [
    "; Focus test strip. One variable per strip. Starting points only.",
    "G21",
    "G90",
    ...(laserDialect() === "huenit" ? [LASER_ARM_COMMAND] : []),
    LASER_OFF_COMMAND,
  ];
  for (const square of plan.squares) {
    out.push(`; SQUARE ${square.index} ${square.label}`);
    out.push(focusSquareGcode(square, place, plan, options));
  }
  out.push(LASER_OFF_COMMAND);
  if (laserDialect() === "huenit") out.push(LASER_DISARM_COMMAND);
  return out.join("\n") + "\n";
}
