export const LANDSCAPE_STORAGE_KEY = "huenit-allow-landscape";

export function readLandscapeAllowed(store: Pick<Storage, "getItem"> | null = defaultStore()): boolean {
  try {
    return store?.getItem(LANDSCAPE_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeLandscapeAllowed(allow: boolean, store: Pick<Storage, "setItem"> | null = defaultStore()): void {
  try {
    store?.setItem(LANDSCAPE_STORAGE_KEY, allow ? "1" : "0");
  } catch {
    /* Storage can be blocked. Portrait stays the default. */
  }
}

export function landscapeDataset(allow: boolean): "on" | "off" {
  return allow ? "on" : "off";
}

export function phoneLikeViewport(
  view: { matchMedia?: (query: string) => { matches: boolean }; innerWidth?: number; innerHeight?: number } = typeof window === "undefined" ? {} : window,
  native = false,
): boolean {
  if (native) return true;
  const coarse = view.matchMedia?.("(pointer: coarse)").matches === true;
  const shortSide = Math.min(view.innerWidth ?? 1024, view.innerHeight ?? 1024);
  return coarse || shortSide <= 540;
}

export function shouldHoldPortrait(allowLandscape: boolean, phoneLike: boolean): boolean {
  return phoneLike && !allowLandscape;
}

export function isLandscapeViewport(
  view: { innerWidth?: number; innerHeight?: number; matchMedia?: (query: string) => { matches: boolean } } = typeof window === "undefined" ? {} : window,
): boolean {
  if (view.matchMedia?.("(orientation: landscape)").matches) return true;
  return (view.innerWidth ?? 0) > (view.innerHeight ?? 1);
}

function defaultStore(): Pick<Storage, "getItem" | "setItem"> | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}
