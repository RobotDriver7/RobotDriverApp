const PRESS_SELECTOR = "button, .rd-tile, .rd-hero, .filebtn, a.rd-tile, .style-card, .material-card, .sample-gallery button, .connect-choices button";

function reducedMotion(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function clearPressed(root: ParentNode = document): void {
  for (const node of root.querySelectorAll(".is-pressed")) node.classList.remove("is-pressed");
}

function dropRipple(target: HTMLElement, clientX: number, clientY: number): void {
  const rect = target.getBoundingClientRect();
  const ripple = document.createElement("span");
  ripple.className = "rd-ripple";
  ripple.style.left = `${clientX - rect.left}px`;
  ripple.style.top = `${clientY - rect.top}px`;
  target.appendChild(ripple);
  const done = () => ripple.remove();
  ripple.addEventListener("animationend", done, { once: true });
  window.setTimeout(done, 520);
}

/** Water-drop ripple from the touch point. Layout stays put. */
export function wirePress(root: Document | HTMLElement = document): void {
  root.addEventListener("pointerdown", (event) => {
    const pointer = event as PointerEvent;
    const target = (pointer.target as HTMLElement | null)?.closest<HTMLElement>(PRESS_SELECTOR);
    if (!target || target.closest(".code, .console, pre")) return;
    if (target instanceof HTMLButtonElement && target.disabled) return;
    target.classList.add("is-pressed");
    if (reducedMotion()) return;
    dropRipple(target, pointer.clientX, pointer.clientY);
  });
  const release = () => clearPressed(root instanceof Document ? root : root);
  root.addEventListener("pointerup", release);
  root.addEventListener("pointercancel", release);
  root.addEventListener("pointerleave", release);
}
