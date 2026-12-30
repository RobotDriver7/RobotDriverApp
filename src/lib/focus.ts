export interface FocusPlan {
  thicknessMm: number;
  focusZ: number;
  note: string;
}

/**
 * Guided focus height. The laser module focuses at a short standoff.
 * Work Z is the arm Z where the spot is smallest on the material surface.
 * Thickness raises the surface, so the saved focus Z is the starting point
 * for a thin scrap; thicker stock needs a higher Z by about the extra thickness.
 */
export function focusForThickness(baseFocusZ: number, baseThicknessMm: number, thicknessMm: number): FocusPlan {
  const thickness = Math.max(0, thicknessMm);
  const base = Math.max(0, baseThicknessMm);
  const focusZ = baseFocusZ + (thickness - base);
  return {
    thicknessMm: thickness,
    focusZ,
    note: `Focus Z ${focusZ.toFixed(2)} mm for ${thickness.toFixed(1)} mm stock. Jog Z until the spot is smallest, then save that Z on the preset.`,
  };
}
