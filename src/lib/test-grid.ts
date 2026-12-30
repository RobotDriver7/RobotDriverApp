import { laserDialect, laserOnCommand, LASER_ARM_COMMAND, LASER_DISARM_COMMAND, LASER_OFF_COMMAND, type PowerScale } from "./laser";
import { designPointToArm, type JobPlacement } from "./placement";

export interface TestGridOptions {
  placement: JobPlacement;
  powerMin: number;
  powerMax: number;
  powerSteps: number;
  speedMin: number;
  speedMax: number;
  speedSteps: number;
  cellMm: number;
  gapMm: number;
  passes: number;
  lineIntervalMm: number;
  z: number;
  travelFeed: number;
  scale: PowerScale;
  zStepMm?: number;
}

export interface TestGridCell {
  col: number;
  row: number;
  powerPercent: number;
  speedMmMin: number;
}

function fmt(value: number): string {
  return value.toFixed(2);
}

function steps(min: number, max: number, count: number): number[] {
  const n = Math.max(2, Math.min(8, Math.round(count)));
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0 : i / (n - 1);
    out.push(min + (max - min) * t);
  }
  return out;
}

export function testGridCells(options: TestGridOptions): TestGridCell[] {
  const powers = steps(options.powerMin, options.powerMax, options.powerSteps);
  const speeds = steps(options.speedMin, options.speedMax, options.speedSteps);
  const cells: TestGridCell[] = [];
  for (let row = 0; row < speeds.length; row++) {
    for (let col = 0; col < powers.length; col++) {
      cells.push({
        col,
        row,
        powerPercent: Math.round(powers[col]!),
        speedMmMin: Math.round(speeds[row]!),
      });
    }
  }
  return cells;
}

export function testGridSizeMm(options: TestGridOptions): { width: number; height: number } {
  const cols = Math.max(2, Math.min(8, Math.round(options.powerSteps)));
  const rows = Math.max(2, Math.min(8, Math.round(options.speedSteps)));
  const label = 8;
  return {
    width: label + cols * options.cellMm + (cols - 1) * options.gapMm,
    height: label + rows * options.cellMm + (rows - 1) * options.gapMm,
  };
}

/** Power increases left to right. Speed increases bottom to top. */
export function testGridGcode(options: TestGridOptions): string {
  const powers = steps(options.powerMin, options.powerMax, options.powerSteps);
  const speeds = steps(options.speedMin, options.speedMax, options.speedSteps);
  const size = testGridSizeMm(options);
  const place: JobPlacement = {
    ...options.placement,
    widthMm: size.width,
    heightMm: size.height,
  };
  const passes = Math.max(1, Math.min(8, Math.round(options.passes)));
  const zStep = Math.max(0, options.zStepMm ?? 0);
  const interval = Math.max(0.05, options.lineIntervalMm);
  const out = [
    "; 2.5 W laser test grid. Power left to right, speed bottom to top.",
    "; Starting points only. Not a cutting job.",
    "G21",
    "G90",
    ...(laserDialect() === "huenit" ? [LASER_ARM_COMMAND] : []),
    LASER_OFF_COMMAND,
    `G0 Z${fmt(options.z)} F${options.travelFeed}`,
  ];

  const labelPower = Math.max(8, Math.min(40, Math.round(options.powerMin)));
  for (let col = 0; col < powers.length; col++) {
    const x = 8 + col * (options.cellMm + options.gapMm) + options.cellMm / 2;
    strokeText(out, place, String(Math.round(powers[col]!)), x - 3, 1.2, labelPower, options);
  }
  for (let row = 0; row < speeds.length; row++) {
    const y = 8 + row * (options.cellMm + options.gapMm) + options.cellMm / 2;
    strokeText(out, place, String(Math.round(speeds[row]!)), 0.4, y - 1.4, labelPower, options);
  }

  for (let pass = 0; pass < passes; pass++) {
    out.push(`; PASS ${pass + 1}/${passes}`);
    out.push(`G0 Z${fmt(options.z - pass * zStep)} F${options.travelFeed}`);
    for (let row = 0; row < speeds.length; row++) {
      for (let col = 0; col < powers.length; col++) {
        const power = powers[col]! / 100;
        const feed = Math.round(speeds[row]!);
        const x0 = 8 + col * (options.cellMm + options.gapMm);
        const y0 = 8 + row * (options.cellMm + options.gapMm);
        hatchCell(out, place, x0, y0, options.cellMm, interval, power, feed, options);
      }
    }
  }

  out.push(LASER_OFF_COMMAND);
  if (laserDialect() === "huenit") out.push(LASER_DISARM_COMMAND);
  return out.join("\n") + "\n";
}

function hatchCell(
  out: string[],
  place: JobPlacement,
  x0: number,
  y0: number,
  size: number,
  interval: number,
  power01: number,
  feed: number,
  options: TestGridOptions,
): void {
  const lines = Math.max(2, Math.round(size / interval));
  for (let i = 0; i < lines; i++) {
    const y = y0 + (i / (lines - 1)) * size;
    const left = i % 2 === 0;
    const a = designPointToArm(left ? x0 : x0 + size, y, place);
    const b = designPointToArm(left ? x0 + size : x0, y, place);
    out.push(`G0 X${fmt(a.x)} Y${fmt(a.y)} F${options.travelFeed}`);
    out.push(laserOnCommand(power01, options.scale));
    out.push(`G1 X${fmt(b.x)} Y${fmt(b.y)} F${feed}`);
    out.push(LASER_OFF_COMMAND);
  }
}

const GLYPHS: Record<string, Array<[number, number, number, number]>> = {
  "0": [[0, 0, 1, 0], [1, 0, 1, 2], [1, 2, 0, 2], [0, 2, 0, 0]],
  "1": [[0.5, 0, 0.5, 2], [0.2, 1.6, 0.5, 2]],
  "2": [[0, 2, 1, 2], [1, 2, 1, 1], [1, 1, 0, 1], [0, 1, 0, 0], [0, 0, 1, 0]],
  "3": [[0, 2, 1, 2], [1, 2, 1, 0], [1, 0, 0, 0], [0, 1, 1, 1]],
  "4": [[0, 2, 0, 1], [0, 1, 1, 1], [1, 2, 1, 0]],
  "5": [[1, 2, 0, 2], [0, 2, 0, 1], [0, 1, 1, 1], [1, 1, 1, 0], [1, 0, 0, 0]],
  "6": [[1, 2, 0, 2], [0, 2, 0, 0], [0, 0, 1, 0], [1, 0, 1, 1], [1, 1, 0, 1]],
  "7": [[0, 2, 1, 2], [1, 2, 0.3, 0]],
  "8": [[0, 0, 1, 0], [1, 0, 1, 2], [1, 2, 0, 2], [0, 2, 0, 0], [0, 1, 1, 1]],
  "9": [[1, 0, 1, 2], [1, 2, 0, 2], [0, 2, 0, 1], [0, 1, 1, 1]],
};

function strokeText(
  out: string[],
  place: JobPlacement,
  text: string,
  x: number,
  y: number,
  powerPercent: number,
  options: TestGridOptions,
): void {
  const scale = 1.6;
  let cursor = x;
  for (const char of text) {
    const glyph = GLYPHS[char];
    if (!glyph) {
      cursor += scale;
      continue;
    }
    for (const [x1, y1, x2, y2] of glyph) {
      const a = designPointToArm(cursor + x1 * scale, y + y1 * scale, place);
      const b = designPointToArm(cursor + x2 * scale, y + y2 * scale, place);
      out.push(`G0 X${fmt(a.x)} Y${fmt(a.y)} F${options.travelFeed}`);
      out.push(laserOnCommand(powerPercent / 100, options.scale));
      out.push(`G1 X${fmt(b.x)} Y${fmt(b.y)} F900`);
      out.push(LASER_OFF_COMMAND);
    }
    cursor += scale * 1.4;
  }
}
