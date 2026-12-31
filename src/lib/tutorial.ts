export interface TourStep {
  id: string;
  target: string;
  title: string;
  body: string;
  prepare?: () => void;
}

export interface TipSpec {
  id: string;
  title: string;
  body: string;
}

const TOUR_KEY = "huenit-tour-seen";
const TIP_PREFIX = "huenit-tip-";

export function tourSeen(): boolean {
  return localStorage.getItem(TOUR_KEY) === "1";
}

export function markTourSeen(): void {
  localStorage.setItem(TOUR_KEY, "1");
}

export function tipSeen(id: string): boolean {
  return localStorage.getItem(TIP_PREFIX + id) === "1";
}

export function markTipSeen(id: string): void {
  localStorage.setItem(TIP_PREFIX + id, "1");
}

export function resetTutorialState(): void {
  localStorage.removeItem(TOUR_KEY);
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith(TIP_PREFIX)) localStorage.removeItem(key);
  }
}

export function reducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export class Tutorial {
  private index = 0;
  private mode: "tour" | "tip" | null = null;
  private lastFocus: HTMLElement | null = null;

  constructor(
    private steps: TourStep[],
    private tips: Record<string, TipSpec>,
  ) {
    $("tour-next").addEventListener("click", () => this.next());
    $("tour-back").addEventListener("click", () => this.back());
    $("tour-skip").addEventListener("click", () => this.close(true));
    $("tip-close").addEventListener("click", () => this.closeTip());
    window.addEventListener("keydown", (event) => this.onKey(event));
    window.addEventListener("resize", () => this.place());
    window.addEventListener("scroll", () => this.place(), true);
  }

  setCopy(steps: TourStep[], tips: Record<string, TipSpec>): void {
    this.steps = steps;
    this.tips = tips;
  }

  startTour(): void {
    this.lastFocus = document.activeElement as HTMLElement | null;
    this.mode = "tour";
    this.index = 0;
    $("tour").classList.remove("hidden");
    $("tip-card").classList.add("hidden");
    document.body.classList.add("tour-open");
    this.showStep();
  }

  dismissTip(): void {
    if (this.mode === "tip") this.closeTip();
  }

  maybeTip(id: string): void {
    if (this.mode || !tourSeen() || tipSeen(id)) return;
    const tip = this.tips[id];
    if (!tip) return;
    this.mode = "tip";
    this.lastFocus = document.activeElement as HTMLElement | null;
    $("tip-title").textContent = tip.title;
    $("tip-body").textContent = tip.body;
    $("tip-card").classList.remove("hidden");
    $("tip-close").focus();
    markTipSeen(id);
  }

  private showStep(): void {
    const step = this.steps[this.index]!;
    step.prepare?.();
    $("tour-kicker").textContent = `${this.index + 1} of ${this.steps.length}`;
    $("tour-title").textContent = step.title;
    $("tour-body").textContent = step.body;
    $("tour-back").toggleAttribute("disabled", this.index === 0);
    $("tour-next").textContent = this.index === this.steps.length - 1 ? "Done" : "Next";
    const dots = $("tour-dots");
    dots.replaceChildren();
    this.steps.forEach((_, index) => {
      const dot = document.createElement("span");
      dot.className = index === this.index ? "on" : "";
      dots.append(dot);
    });
    window.setTimeout(() => this.place(), reducedMotion() ? 0 : 220);
    window.setTimeout(() => this.place(), reducedMotion() ? 40 : 480);
    $("tour-next").focus();
  }

  private place(): void {
    if (this.mode !== "tour") return;
    const step = this.steps[this.index]!;
    const target = document.querySelector<HTMLElement>(step.target);
    const spot = $("tour-spot");
    const dim = $("tour-dim");
    if (!target) {
      spot.style.opacity = "0";
      dim.style.clipPath = "";
      return;
    }
    target.scrollIntoView({ block: "center", behavior: reducedMotion() ? "auto" : "smooth" });
    const rect = target.getBoundingClientRect();
    const pad = 8;
    const x = Math.max(8, rect.left - pad);
    const y = Math.max(8, rect.top - pad);
    const w = Math.min(window.innerWidth - x - 8, rect.width + pad * 2);
    const h = Math.min(window.innerHeight - y - 8, rect.height + pad * 2);
    spot.style.opacity = "1";
    spot.style.left = `${x}px`;
    spot.style.top = `${y}px`;
    spot.style.width = `${w}px`;
    spot.style.height = `${h}px`;
    dim.style.clipPath = `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${x}px ${y}px, ${x}px ${y + h}px, ${x + w}px ${y + h}px, ${x + w}px ${y}px, ${x}px ${y}px)`;
    const card = $("tour-card");
    if (window.innerWidth < 720) {
      card.style.top = "auto";
      card.style.bottom = "calc(88px + env(safe-area-inset-bottom))";
    } else {
      card.style.bottom = "auto";
      const below = y + h + 12;
      const cardTop = below + card.offsetHeight < window.innerHeight - 12 ? below : Math.max(12, y - card.offsetHeight - 12);
      card.style.top = `${cardTop}px`;
    }
  }

  private next(): void {
    if (this.index >= this.steps.length - 1) {
      this.close(true);
      return;
    }
    this.index += 1;
    this.showStep();
  }

  private back(): void {
    if (this.index === 0) return;
    this.index -= 1;
    this.showStep();
  }

  private close(mark: boolean): void {
    if (mark) markTourSeen();
    this.mode = null;
    $("tour").classList.add("hidden");
    document.body.classList.remove("tour-open");
    this.lastFocus?.focus();
  }

  private closeTip(): void {
    this.mode = null;
    $("tip-card").classList.add("hidden");
    this.lastFocus?.focus();
  }

  private onKey(event: KeyboardEvent): void {
    if (!this.mode) return;
    if (event.key === "Escape") {
      event.preventDefault();
      if (this.mode === "tip") this.closeTip();
      else this.close(true);
      return;
    }
    if (event.key !== "Tab") return;
    const root = this.mode === "tip" ? $("tip-card") : $("tour-card");
    const focusable = [...root.querySelectorAll<HTMLElement>("button")].filter((item) => !item.hasAttribute("disabled"));
    if (!focusable.length) return;
    const first = focusable[0]!;
    const last = focusable[focusable.length - 1]!;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }
}

function $(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el;
}
