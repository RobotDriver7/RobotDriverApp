/** Calibration keys. Real-arm keys stay the historical names so saved setups survive. Mock uses a separate prefix. */

export type SetupScope = "real" | "mock";

export const CALIBRATION_FIELDS = [
  "mat-fit",
  "reference",
  "skew",
  "dot-cal",
  "dot-bare",
  "pointer-s",
  "pointer-threshold",
  "surface-z",
] as const;

export type CalibrationField = (typeof CALIBRATION_FIELDS)[number];

const REAL_KEYS: Record<CalibrationField, string> = {
  "mat-fit": "huenit-mat-fit",
  reference: "huenit-reference",
  skew: "huenit-skew",
  "dot-cal": "huenit-dot-cal",
  "dot-bare": "huenit-dot-bare",
  "pointer-s": "huenit-pointer-s",
  "pointer-threshold": "huenit-pointer-threshold",
  "surface-z": "huenit-surface-z",
};

export function calibrationKey(scope: SetupScope, field: CalibrationField): string {
  return scope === "mock" ? `huenit-mock-${field}` : REAL_KEYS[field];
}

export function scopeForLink(kind: "usb" | "ble" | "mock" | null): SetupScope {
  return kind === "mock" ? "mock" : "real";
}

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function readCalibrationRaw(store: KeyValueStore, scope: SetupScope): Record<CalibrationField, string | null> {
  const out = {} as Record<CalibrationField, string | null>;
  for (const field of CALIBRATION_FIELDS) out[field] = store.getItem(calibrationKey(scope, field));
  return out;
}

export function writeCalibrationRaw(
  store: KeyValueStore,
  scope: SetupScope,
  values: Partial<Record<CalibrationField, string | null>>,
): void {
  for (const field of CALIBRATION_FIELDS) {
    if (!(field in values)) continue;
    const key = calibrationKey(scope, field);
    const value = values[field];
    if (value == null || value === "") store.removeItem(key);
    else store.setItem(key, value);
  }
}
