import type { Point2 } from "./contour";
import { MAT_HEIGHT_IN, MAT_INCH_MM, MAT_WIDTH_IN } from "./mat-synth";
import type { ShapeDetection, ShapeKind } from "./shape";

export type ManualKind = "triangle" | "square" | "rectangle" | "circle" | "oval";
export type ManualUnit = "mm" | "in";

export interface ManualDraft {
  kind: string;
  unit: string;
  width: string;
  height: string;
  stopX: string;
  stopY: string;
}

export interface ManualPiece {
  kind: ManualKind;
  unit: ManualUnit;
  widthMm: number;
  heightMm: number;
  widthIn: number;
  heightIn: number;
  stopX: number;
  stopY: number;
}

export interface ManualParse {
  ok: boolean;
  piece?: ManualPiece;
  error?: string;
}

export const MANUAL_STORE_KEY = "huenit-manual-piece";
export const GRID_SNAP_IN = 0.125;

const KINDS: ManualKind[] = ["triangle", "square", "rectangle", "circle", "oval"];

export function isManualKind(value: string): value is ManualKind {
  return (KINDS as string[]).includes(value);
}

export function unitOf(value: string): ManualUnit {
  return value === "mm" ? "mm" : "in";
}

export function toMm(value: number, unit: ManualUnit): number {
  return unit === "mm" ? value : value * MAT_INCH_MM;
}

export function fromMm(mm: number, unit: ManualUnit): number {
  return unit === "mm" ? mm : mm / MAT_INCH_MM;
}

export function formatUnit(mm: number, unit: ManualUnit): string {
  const value = fromMm(mm, unit);
  return unit === "mm" ? value.toFixed(1) : value.toFixed(2);
}

export function convertDisplayedSize(raw: string, from: ManualUnit, to: ManualUnit): string {
  const value = Number(raw);
  if (!raw.trim() || !Number.isFinite(value)) return raw;
  return formatUnit(toMm(value, from), to);
}

function readNumber(raw: string): number | null {
  const text = raw.trim();
  if (!text) return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

export function needsHeight(kind: ManualKind): boolean {
  return kind === "triangle" || kind === "rectangle" || kind === "oval";
}

export function parseManualDraft(draft: ManualDraft): ManualParse {
  if (!isManualKind(draft.kind)) return { ok: false, error: "Choose a triangle, square, rectangle, circle, or oval." };
  const unit = unitOf(draft.unit);
  const width = readNumber(draft.width);
  if (width == null) return { ok: false, error: "Enter the workpiece width from the calipers." };
  if (!(width > 0)) return { ok: false, error: "Width must be greater than zero." };
  let height = width;
  if (needsHeight(draft.kind)) {
    const entered = readNumber(draft.height);
    if (entered == null) return { ok: false, error: "Enter the workpiece height from the calipers." };
    if (!(entered > 0)) return { ok: false, error: "Height must be greater than zero." };
    height = entered;
  }
  const stopX = readNumber(draft.stopX);
  const stopY = readNumber(draft.stopY);
  if (stopX == null || stopY == null) return { ok: false, error: "Enter the stop position in inches on the mat." };
  const widthMm = toMm(width, unit);
  const heightMm = toMm(draft.kind === "square" || draft.kind === "circle" ? width : height, unit);
  const widthIn = widthMm / MAT_INCH_MM;
  const heightIn = heightMm / MAT_INCH_MM;
  if (stopX < 0 || stopY < 0 || stopX > MAT_WIDTH_IN || stopY > MAT_HEIGHT_IN) {
    return { ok: false, error: "The stop must stay on the 8 × 6 inch mat." };
  }
  if (stopX + widthIn > MAT_WIDTH_IN + 1e-6 || stopY + heightIn > MAT_HEIGHT_IN + 1e-6) {
    return { ok: false, error: "That size does not fit on the mat from this stop." };
  }
  return {
    ok: true,
    piece: { kind: draft.kind, unit, widthMm, heightMm, widthIn, heightIn, stopX, stopY },
  };
}

export function snapInch(value: number, step = GRID_SNAP_IN): number {
  return Math.round(value / step) * step;
}

export function clampStop(piece: Pick<ManualPiece, "widthIn" | "heightIn">, stopX: number, stopY: number): { stopX: number; stopY: number } {
  const maxX = Math.max(0, MAT_WIDTH_IN - piece.widthIn);
  const maxY = Math.max(0, MAT_HEIGHT_IN - piece.heightIn);
  return {
    stopX: Math.min(maxX, Math.max(0, snapInch(stopX))),
    stopY: Math.min(maxY, Math.max(0, snapInch(stopY))),
  };
}

function outlineCenter(outline: readonly Point2[]): Point2 {
  const xs = outline.map((point) => point.x);
  const ys = outline.map((point) => point.y);
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
}

function ellipse(cx: number, cy: number, rx: number, ry: number, steps = 64): Point2[] {
  return Array.from({ length: steps }, (_, index) => {
    const rad = (index / steps) * Math.PI * 2;
    return { x: cx + Math.cos(rad) * rx, y: cy + Math.sin(rad) * ry };
  });
}

/** Outline in mat millimetres. The base sits on the tape, with the lower-left corner on the stop. */
export function manualOutline(piece: ManualPiece): Point2[] {
  const x0 = piece.stopX * MAT_INCH_MM;
  const y0 = piece.stopY * MAT_INCH_MM;
  const w = piece.widthMm;
  const h = piece.heightMm;
  if (piece.kind === "circle" || piece.kind === "oval") {
    return ellipse(x0 + w / 2, y0 + h / 2, w / 2, h / 2);
  }
  if (piece.kind === "triangle") {
    return [
      { x: x0, y: y0 },
      { x: x0 + w, y: y0 },
      { x: x0 + w / 2, y: y0 + h },
    ];
  }
  return [
    { x: x0, y: y0 },
    { x: x0 + w, y: y0 },
    { x: x0 + w, y: y0 + h },
    { x: x0, y: y0 + h },
  ];
}

export function shapeFromManual(piece: ManualPiece, outlineMatMm: Point2[]): ShapeDetection {
  const center = outlineCenter(outlineMatMm);
  const kind: ShapeKind = piece.kind;
  const triangleCenter = piece.kind === "triangle"
    ? { x: piece.stopX * MAT_INCH_MM + piece.widthMm / 2, y: piece.stopY * MAT_INCH_MM + piece.heightMm / 3 }
    : center;
  return {
    kind,
    confidence: 1,
    outline: outlineMatMm,
    vertices: piece.kind === "circle" || piece.kind === "oval" ? [] : outlineMatMm,
    centroid: triangleCenter,
    incenter: triangleCenter,
    width: piece.widthMm,
    height: piece.heightMm,
    radius: piece.kind === "circle" ? piece.widthMm / 2 : null,
    angleDeg: piece.kind === "triangle" ? 90 : 0,
    area: piece.kind === "circle" || piece.kind === "oval"
      ? Math.PI * (piece.widthMm / 2) * (piece.heightMm / 2)
      : piece.kind === "triangle"
        ? (piece.widthMm * piece.heightMm) / 2
        : piece.widthMm * piece.heightMm,
  };
}

/** Keep a taped triangle pointing up after the mat pose maps it into arm coordinates. */
export function orientManualShape(shape: ShapeDetection, poseAngleDeg: number): ShapeDetection {
  if (shape.kind !== "triangle") return shape;
  return { ...shape, angleDeg: poseAngleDeg + 90 };
}

export function manualLabel(piece: ManualPiece): string {
  const size = piece.unit === "mm"
    ? `${piece.widthMm.toFixed(1)} × ${piece.heightMm.toFixed(1)} mm`
    : `${piece.widthIn.toFixed(2)} × ${piece.heightIn.toFixed(2)} in`;
  return `${size} ${piece.kind}, base on the tape, stop at ${piece.stopX.toFixed(2)}, ${piece.stopY.toFixed(2)} in`;
}

export function saveManualPiece(store: Pick<Storage, "setItem">, piece: ManualPiece): void {
  store.setItem(MANUAL_STORE_KEY, JSON.stringify(piece));
}

export function loadManualPiece(store: Pick<Storage, "getItem">): ManualPiece | null {
  try {
    const raw = store.getItem(MANUAL_STORE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ManualPiece>;
    if (!parsed.kind || !isManualKind(parsed.kind)) return null;
    const draft: ManualDraft = {
      kind: parsed.kind,
      unit: parsed.unit === "mm" ? "mm" : "in",
      width: String(parsed.unit === "mm" ? parsed.widthMm ?? "" : parsed.widthIn ?? ""),
      height: String(parsed.unit === "mm" ? parsed.heightMm ?? "" : parsed.heightIn ?? ""),
      stopX: String(parsed.stopX ?? ""),
      stopY: String(parsed.stopY ?? ""),
    };
    const checked = parseManualDraft(draft);
    return checked.ok ? checked.piece! : null;
  } catch {
    return null;
  }
}
