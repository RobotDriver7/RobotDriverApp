const PRESS_SELECTOR = ".rd-tile, .rd-hero, .tools-recent button, .sample-gallery button, .diag-report-list button, .style-card, .material-card, a.rd-tile, .help-actions button, .saved-work button, .import-actions button, .connect-choices button, .teach-projects button, .source-tiles .rd-tile";

function reducedMotion(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function clearPressed(root: ParentNode = document): void {
  for (const node of root.querySelectorAll(".is-pressed")) node.classList.remove("is-pressed");
}

/** Instant press on tiles and hero cards. Dense controls keep their own feedback. */
export function wirePress(root: Document | HTMLElement = document): void {
  root.addEventListener("pointerdown", (event) => {
    const pointer = event as PointerEvent;
    const target = (pointer.target as HTMLElement | null)?.closest<HTMLElement>(PRESS_SELECTOR);
    if (!target || target.closest(".jog-pad, .xy-pad, .z-rocker, .code, .console, pre")) return;
    if (reducedMotion()) return;
    const rect = target.getBoundingClientRect();
    target.style.setProperty("--press-x", `${pointer.clientX - rect.left}px`);
    target.style.setProperty("--press-y", `${pointer.clientY - rect.top}px`);
    target.classList.add("is-pressed");
  });
  const release = () => clearPressed(root instanceof Document ? root : root);
  root.addEventListener("pointerup", release);
  root.addEventListener("pointercancel", release);
  root.addEventListener("pointerleave", release);
}
