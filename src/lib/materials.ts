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
  goodFor?: string;
  tips?: string;
  safety?: string;
  swatch?: string;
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
    goodFor: "Names, drawings, and light photo outlines.",
    tips: "Start at 70% and 1800 mm/min. One pass is usually enough.",
    safety: "Wood smoke needs ventilation. Keep a scrap test nearby.",
    swatch: "#d7b48a",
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
    goodFor: "Darker marks on dense wood.",
    tips: "Use 85% and 1200 mm/min. A second pass deepens the mark.",
    safety: "Hardwood smoke needs ventilation. Do not leave the job unattended.",
    swatch: "#8d5a32",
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
    goodFor: "Signs and outlines on thin sheet.",
    tips: "80% and 1400 mm/min. Test across a glue line.",
    safety: "Plywood glue can make harsh fumes. Ventilate well.",
    swatch: "#c8a36a",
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
    goodFor: "Fast marks and simple shapes.",
    tips: "65% and 1600 mm/min. Lower power if the edge chars.",
    safety: "MDF dust and smoke need ventilation.",
    swatch: "#b08968",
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
    goodFor: "Logos and light outlines.",
    tips: "35% and 1800 mm/min. Test a hidden scrap first.",
    safety: "Leather fumes need ventilation. Avoid coated or unknown hides.",
    swatch: "#8a4b32",
  },
  {
    id: "copy-paper-cut",
    name: "Copy paper (cut)",
    builtin: true,
    powerPercent: 22,
    speedMmMin: 780,
    passes: 1,
    lineIntervalMm: 0.2,
    thicknessMm: 0.1,
    focusZ: 0,
    zStepMm: 0,
    workpieceHeightMm: 0.1,
    notes: "Starting point for 20 lb copy paper on this 2.5 W diode. Fast and low power, just enough to cut without scorching. Dial it in with the paper test square.",
    goodFor: "Cutting paper snowflakes and light paper shapes.",
    tips: "Start at 22% and 780 mm/min. If the cut does not separate, slow down a little. If the edge browns, go faster or lower the power.",
    safety: "Stay with the arm, paper can ignite. Keep water nearby and do not leave the job.",
    swatch: "#f4f1ea",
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
    goodFor: "Paper cards and light marks.",
    tips: "20% and 2200 mm/min. Stop if the edge browns.",
    safety: "Paper can ignite. Stay with the job and keep water nearby.",
    swatch: "#d9c7a2",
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
    goodFor: "Coasters and light drawings.",
    tips: "45% and 1600 mm/min. One light pass.",
    safety: "Cork scorches and smokes. Ventilate and watch the job.",
    swatch: "#c4a574",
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
    goodFor: "Tags and labels on dyed metal.",
    tips: "100% and 800 mm/min. Bare metal will not mark.",
    safety: "Wear goggles. The beam can reflect from shiny metal.",
    swatch: "#6d7c8a",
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
    goodFor: "Removing a painted layer.",
    tips: "55% and 1400 mm/min. Test the coating first.",
    safety: "Unknown coatings can make toxic fumes. Ventilate. No PVC or vinyl.",
    swatch: "#4f6f62",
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
    goodFor: "Frosted marks on dark acrylic.",
    tips: "60% and 1200 mm/min. Clear acrylic will not mark.",
    safety: "Acrylic fumes need ventilation. No PVC or vinyl.",
    swatch: "#2c3338",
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
    goodFor: (input.goodFor ?? input.notes).trim(),
    tips: (input.tips ?? `Start at ${Math.round(input.powerPercent)}% and ${Math.round(input.speedMmMin)} mm/min.`).trim(),
    safety: (input.safety ?? "Ventilate. Do not engrave PVC or vinyl.").trim(),
    swatch: input.swatch || "#c8b48a",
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
