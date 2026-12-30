/** HUENIT laser module used by this app. Light surface engraving only. */
export const LASER_MODULE = {
  opticalPowerMw: 2500,
  opticalPowerW: 2.5,
  purpose: "light surface engraving",
} as const;

export interface MaterialPreset {
  id: string;
  name: string;
  builtin: boolean;
  /** Laser power as a percent of the 2.5 W module, 1–100. */
  powerPercent: number;
  /** Burn feed in mm/min. */
  speedMmMin: number;
  passes: number;
  /** Raster line spacing in millimeters. */
  lineIntervalMm: number;
  /** Material thickness in millimeters, used by the focus helper. */
  thicknessMm?: number;
  /** Arm Z where the laser spot is smallest on this material. */
  focusZ?: number;
  /** Optional Z drop after each pass. */
  zStepMm?: number;
  /** Mat top to workpiece top, millimetres. */
  workpieceHeightMm?: number;
  /** Extra Z from the workpiece top to the focused spot. */
  focusDistanceMm?: number;
  /** Lowest visible M1601 S. */
  laserThresholdS?: number;
  /** Highest visible M1601 S that left no mark. */
  pointerS?: number;
  notes: string;
}

/**
 * Conservative starting points for a 2.5 W diode doing a light surface mark.
 * They are not measured on this arm. Dial them in with the test grid.
 */
export const BUILTIN_PRESETS: readonly MaterialPreset[] = [
  {
    id: "softwood",
    name: "Softwood",
    builtin: true,
    powerPercent: 70,
    speedMmMin: 1800,
    passes: 1,
    lineIntervalMm: 0.15,
    thicknessMm: 3,
    focusZ: 0,
    zStepMm: 0,
    notes: "Pine, basswood, balsa. Light mark.",
  },
  {
    id: "hardwood",
    name: "Hardwood",
    builtin: true,
    powerPercent: 85,
    speedMmMin: 1200,
    passes: 1,
    lineIntervalMm: 0.12,
    notes: "Oak, maple, walnut. Hardwoods need more dwell.",
  },
  {
    id: "plywood",
    name: "Plywood",
    builtin: true,
    powerPercent: 80,
    speedMmMin: 1400,
    passes: 1,
    lineIntervalMm: 0.12,
    notes: "Birch or similar face veneer. Glue lines can mark unevenly.",
  },
  {
    id: "mdf",
    name: "MDF",
    builtin: true,
    powerPercent: 65,
    speedMmMin: 1600,
    passes: 1,
    lineIntervalMm: 0.15,
    notes: "Marks readily and can char. Start light.",
  },
  {
    id: "leather",
    name: "Leather",
    builtin: true,
    powerPercent: 35,
    speedMmMin: 1800,
    passes: 1,
    lineIntervalMm: 0.12,
    notes: "Vegetable-tanned leather. Test a scrap; finishes vary.",
  },
  {
    id: "cardboard",
    name: "Cardboard / paper",
    builtin: true,
    powerPercent: 20,
    speedMmMin: 2200,
    passes: 1,
    lineIntervalMm: 0.18,
    notes: "Low power. Paper and cardboard can ignite.",
  },
  {
    id: "cork",
    name: "Cork",
    builtin: true,
    powerPercent: 45,
    speedMmMin: 1600,
    passes: 1,
    lineIntervalMm: 0.15,
    notes: "Light surface mark. Cork scorches quickly.",
  },
  {
    id: "anodized-aluminum",
    name: "Anodized aluminum",
    builtin: true,
    powerPercent: 100,
    speedMmMin: 800,
    passes: 1,
    lineIntervalMm: 0.08,
    notes: "Marking only: removes the dye layer. Bare aluminum will not mark.",
  },
  {
    id: "coated",
    name: "Coated / painted",
    builtin: true,
    powerPercent: 55,
    speedMmMin: 1400,
    passes: 1,
    lineIntervalMm: 0.1,
    notes: "Removes paint or coating to show the base. Fumes depend on the coating.",
  },
  {
    id: "acrylic-dark",
    name: "Dark / opaque acrylic",
    builtin: true,
    powerPercent: 60,
    speedMmMin: 1200,
    passes: 1,
    lineIntervalMm: 0.1,
    notes: "Dark or opaque acrylic can frost. Clear acrylic will not engrave with this diode laser.",
  },
];

export const CLEAR_ACRYLIC_NOTE =
  "Clear acrylic will not engrave with a diode laser. The beam passes through it.";

export function clampPreset(input: MaterialPreset): MaterialPreset {
  return {
    ...input,
    name: input.name.trim() || "Untitled material",
    powerPercent: clamp(input.powerPercent, 1, 100),
    speedMmMin: clamp(input.speedMmMin, 60, 6000),
    passes: Math.round(clamp(input.passes, 1, 8)),
    lineIntervalMm: clamp(input.lineIntervalMm, 0.05, 1),
    thicknessMm: clamp(input.thicknessMm ?? 3, 0, 40),
    focusZ: clamp(input.focusZ ?? 0, -20, 80),
    zStepMm: clamp(input.zStepMm ?? 0, 0, 2),
    workpieceHeightMm: clamp(input.workpieceHeightMm ?? input.thicknessMm ?? 3, 0, 80),
    focusDistanceMm: clamp(input.focusDistanceMm ?? 0, -20, 80),
    laserThresholdS: Math.round(clamp(input.laserThresholdS ?? 1, 1, 40)),
    pointerS: Math.round(clamp(input.pointerS ?? input.laserThresholdS ?? 1, 1, 40)),
    notes: input.notes.trim(),
  };
}

export function findPreset(
  id: string,
  custom: readonly MaterialPreset[],
): MaterialPreset | null {
  return custom.find((item) => item.id === id) ?? BUILTIN_PRESETS.find((item) => item.id === id) ?? null;
}

export function newPresetId(): string {
  return `preset-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}
