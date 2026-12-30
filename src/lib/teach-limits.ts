export interface TaughtBand {
  z: number;
  inner: number;
  outer: number;
}

const KEY = "huenit-taught-limits";

export function loadTaughtLimits(deviceKey: string): TaughtBand[] {
  try {
    const raw = localStorage.getItem(`${KEY}:${deviceKey}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as TaughtBand[];
    return parsed.filter((band) => Number.isFinite(band.z) && band.inner > 0 && band.outer > band.inner);
  } catch {
    return [];
  }
}

export function saveTaughtLimits(deviceKey: string, bands: readonly TaughtBand[]): void {
  localStorage.setItem(`${KEY}:${deviceKey}`, JSON.stringify(bands));
}

export function upsertTaughtBand(bands: readonly TaughtBand[], next: TaughtBand): TaughtBand[] {
  const rest = bands.filter((band) => Math.abs(band.z - next.z) > 0.5);
  return [...rest, next].sort((a, b) => a.z - b.z);
}

/** Interpolate a taught inner/outer radius at this Z. Null when nothing is saved. */
export function taughtBandAt(bands: readonly TaughtBand[], z: number): { inner: number; outer: number } | null {
  if (!bands.length) return null;
  // One taught height only overrides the model near that height. Reach changes with Z.
  if (bands.length === 1) {
    if (Math.abs(z - bands[0]!.z) > 8) return null;
    return { inner: bands[0]!.inner, outer: bands[0]!.outer };
  }
  if (z <= bands[0]!.z) return { inner: bands[0]!.inner, outer: bands[0]!.outer };
  const last = bands[bands.length - 1]!;
  if (z >= last.z) return { inner: last.inner, outer: last.outer };
  for (let i = 1; i < bands.length; i++) {
    const from = bands[i - 1]!;
    const to = bands[i]!;
    if (z > to.z) continue;
    const t = (z - from.z) / Math.max(0.001, to.z - from.z);
    return {
      inner: from.inner + (to.inner - from.inner) * t,
      outer: from.outer + (to.outer - from.outer) * t,
    };
  }
  return { inner: last.inner, outer: last.outer };
}
