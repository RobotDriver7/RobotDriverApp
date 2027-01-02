let loadToken = 0;
let shimmerTimer = 0;

export function reducedMotion(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function markScreenEnter(screen: HTMLElement | null): void {
  if (!screen) return;
  screen.classList.remove("screen-enter");
  if (reducedMotion()) return;
  void screen.offsetWidth;
  screen.classList.add("screen-enter");
}

export function setNavShimmer(on: boolean): void {
  const shimmer = document.getElementById("nav-shimmer");
  if (!shimmer) return;
  shimmer.classList.toggle("hidden", !on);
  shimmer.setAttribute("aria-hidden", on ? "false" : "true");
}

/** Paint the next screen first, then run slower work. Shimmer appears only if that work is still going. */
export function paintThenLoad(paint: () => void, load?: () => void): void {
  const token = ++loadToken;
  paint();
  if (!load) {
    setNavShimmer(false);
    return;
  }
  window.clearTimeout(shimmerTimer);
  shimmerTimer = window.setTimeout(() => {
    if (token === loadToken) setNavShimmer(true);
  }, 140);
  requestAnimationFrame(() => {
    window.setTimeout(() => {
      if (token !== loadToken) return;
      try {
        load();
      } finally {
        if (token === loadToken) {
          window.clearTimeout(shimmerTimer);
          setNavShimmer(false);
        }
      }
    }, 0);
  });
}
