import { fillRichText } from "./rich-text";

function fillGuideText(node: HTMLElement, source: string): void {
  fillRichText(node, source);
}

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
  target?: string;
}

export interface SpotBox {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

const TOUR_KEY = "huenit-tour-seen";
const TIP_PREFIX = "huenit-tip-";

function safeInset(side: "top" | "right" | "bottom" | "left"): number {
  const probe = document.createElement("div");
  probe.style.cssText = `position:absolute;visibility:hidden;pointer-events:none;width:0;height:0;padding-${side}:env(safe-area-inset-${side}, 0px)`;
  document.body.appendChild(probe);
  const value = parseFloat(getComputedStyle(probe).getPropertyValue(`padding-${side}`)) || 0;
  probe.remove();
  return value;
}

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

export function dockSide(targetMid: number, viewportHeight: number): "top" | "bottom" {
  return targetMid >= viewportHeight / 2 ? "top" : "bottom";
}

export function boxesOverlap(a: SpotBox, b: SpotBox, gap = 0): boolean {
  return a.bottom + gap > b.top && a.top - gap < b.bottom && a.right + gap > b.left && a.left - gap < b.right;
}

/** Keep the highlight, including its ring, from covering the next element. */
export function clipSpotBefore(spot: SpotBox, edge: number, stroke = 2): SpotBox | null {
  const next = { ...spot, bottom: Math.min(spot.bottom, edge - stroke) };
  if (next.bottom - next.top < 12 || next.right - next.left < 12) return null;
  return next;
}

export function clipSpotAwayFromCard(spot: SpotBox, card: SpotBox, gap = 8): SpotBox | null {
  if (!boxesOverlap(spot, card, gap)) return spot;
  const next = { ...spot };
  const cardMid = (card.top + card.bottom) / 2;
  const spotMid = (spot.top + spot.bottom) / 2;
  if (cardMid <= spotMid) next.top = Math.max(next.top, card.bottom + gap);
  else next.bottom = Math.min(next.bottom, card.top - gap);
  if (next.bottom - next.top < 12 || next.right - next.left < 12) return null;
  return next;
}

export function selectorParts(selector: string): string[] {
  return selector.split(",").map((part) => part.trim()).filter(Boolean);
}

function visibleTarget(selector: string): HTMLElement | null {
  for (const part of selectorParts(selector)) {
    for (const node of document.querySelectorAll<HTMLElement>(part)) {
      const style = getComputedStyle(node);
      if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) continue;
      if (node.closest(".hidden")) continue;
      const rect = node.getBoundingClientRect();
      if (rect.width < 4 || rect.height < 4) continue;
      return node;
    }
  }
  return null;
}

function boxOf(el: HTMLElement): SpotBox {
  const rect = el.getBoundingClientRect();
  return { top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right };
}

function shownBox(node: HTMLElement): boolean {
  if (node.closest(".hidden, #tour, #tip-card")) return false;
  const style = getComputedStyle(node);
  if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) return false;
  const rect = node.getBoundingClientRect();
  return rect.width >= 4 && rect.height >= 4;
}

/** Next visible block after the target, such as the mat under the placement buttons. */
export function nextVisibleAfter(target: HTMLElement): HTMLElement | null {
  let node: HTMLElement | null = target;
  while (node && node !== document.body) {
    let sibling = node.nextElementSibling;
    while (sibling) {
      if (sibling instanceof HTMLElement && shownBox(sibling)) return sibling;
      sibling = sibling.nextElementSibling;
    }
    node = node.parentElement;
  }
  return null;
}

export class Tutorial {
  private index = 0;
  private mode: "tour" | "tip" | null = null;
  private lastFocus: HTMLElement | null = null;
  private hot: HTMLElement | null = null;
  private placeGen = 0;
  private tipTarget = "";
  private placing = false;
  private queued = 0;
  private lockedY = 0;
  private backgroundLocked = false;
  private miniTour = false;
  private miniEnd: (() => void) | null = null;
  private mainSteps: TourStep[] | null = null;
  private tipDock: "top" | "bottom" | null = null;

  constructor(
    private steps: TourStep[],
    private tips: Record<string, TipSpec>,
    private onFinish?: () => void,
  ) {
    $("tour-next").addEventListener("click", () => this.next());
    $("tour-back").addEventListener("click", () => this.back());
    $("tour-skip").addEventListener("click", () => this.close(true));
    $("tip-close").addEventListener("click", () => this.closeTip());
    window.addEventListener("keydown", (event) => this.onKey(event));
    window.addEventListener("resize", () => this.queuePlace(true));
    window.addEventListener("scroll", () => this.queuePlace(), true);
    window.visualViewport?.addEventListener("resize", () => this.queuePlace(true));
    window.visualViewport?.addEventListener("scroll", () => this.queuePlace());
    document.addEventListener("touchmove", (event) => this.blockBackgroundScroll(event), { passive: false });
    document.addEventListener("wheel", (event) => this.blockBackgroundScroll(event), { passive: false });
  }

  setCopy(steps: TourStep[], tips: Record<string, TipSpec>): void {
    this.steps = steps;
    this.tips = tips;
  }

  mainTourActive(): boolean {
    return this.mode === "tour" && !this.miniTour;
  }

  tourActive(): boolean {
    return this.mode === "tour";
  }

  startTour(): void {
    this.miniTour = false;
    this.miniEnd = null;
    if (this.mainSteps) {
      this.steps = this.mainSteps;
      this.mainSteps = null;
    }
    this.lastFocus = document.activeElement as HTMLElement | null;
    this.mode = "tour";
    this.index = 0;
    $("tour").classList.remove("hidden");
    $("tip-card").classList.add("hidden");
    document.getElementById("tip-dim")?.classList.add("hidden");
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
    this.tipTarget = tip.target || "";
    this.tipDock = null;
    this.lastFocus = document.activeElement as HTMLElement | null;
    $("tip-title").textContent = tip.title;
    fillGuideText($("tip-body"), tip.body);
    const card = $("tip-card");
    card.classList.remove("hidden");
    document.getElementById("tip-dim")?.classList.remove("hidden");
    markTipSeen(id);
    const target = this.tipTarget ? visibleTarget(this.tipTarget) : null;
    const landscape = document.documentElement.dataset.landscape === "on" && window.innerWidth > window.innerHeight;
    if (!landscape) target?.scrollIntoView({ block: "center", inline: "nearest", behavior: "auto" });
    this.placeTip();
    this.tipDock = card.dataset.dock === "top" ? "top" : "bottom";
    this.lockBackground();
    $("tip-close").focus({ preventScroll: true });
  }

  private showStep(): void {
    if (this.miniTour && !this.seekMiniTarget(1)) {
      this.close(true);
      return;
    }
    const step = this.steps[this.index]!;
    this.clearHot();
    this.hideSpot();
    document.body.classList.toggle("tour-preview", step.id === "preview");
    step.prepare?.();
    $("tour-kicker").textContent = `${this.index + 1} of ${this.steps.length}`;
    $("tour-title").textContent = step.title;
    fillGuideText($("tour-body"), step.body);
    $("tour-back").toggleAttribute("disabled", this.index === 0);
    $("tour-next").textContent = this.index === this.steps.length - 1 ? "Done" : "Next";
    const dots = $("tour-dots");
    dots.replaceChildren();
    this.steps.forEach((_, index) => {
      const dot = document.createElement("span");
      dot.className = index === this.index ? "on" : "";
      dots.append(dot);
    });
    this.releaseBackground();
    const card = $("tour-card");
    this.dockCard(card, null, "top");
    this.reserve(card);
    const target = visibleTarget(step.target);
    if (target) this.scrollTargetIntoView(target, card);
    this.place();
    this.lockBackground();
    this.refreshSpot();
    this.schedulePlace();
    $("tour-next").focus({ preventScroll: true });
  }

  /** Short coach tour that reuses the docked card, spotlight, and scroll lock. */
  startMiniTour(steps: TourStep[], onEnd?: () => void): void {
    if (!steps.length || this.mainTourActive()) return;
    if (!this.mainSteps) this.mainSteps = this.steps;
    this.miniTour = true;
    this.miniEnd = onEnd ?? null;
    this.steps = steps;
    this.lastFocus = document.activeElement as HTMLElement | null;
    this.mode = "tour";
    this.index = 0;
    $("tour").classList.remove("hidden");
    $("tip-card").classList.add("hidden");
    document.getElementById("tip-dim")?.classList.add("hidden");
    document.body.classList.add("tour-open");
    this.showStep();
  }

  private lockBackground(): void {
    if (this.backgroundLocked) return;
    this.lockedY = window.scrollY;
    document.documentElement.classList.add("tour-lock");
    document.body.classList.add("tour-lock");
    document.body.style.position = "fixed";
    document.body.style.top = `-${this.lockedY}px`;
    document.body.style.left = "0";
    document.body.style.right = "0";
    document.body.style.width = "100%";
    this.backgroundLocked = true;
  }

  private releaseBackground(): void {
    if (!this.backgroundLocked) return;
    document.documentElement.classList.remove("tour-lock");
    document.body.classList.remove("tour-lock");
    document.body.style.position = "";
    document.body.style.top = "";
    document.body.style.left = "";
    document.body.style.right = "";
    document.body.style.width = "";
    this.backgroundLocked = false;
    window.scrollTo(0, this.lockedY);
  }

  private unlockBackground(): void {
    this.releaseBackground();
  }

  private refreshSpot(): void {
    if (this.mode !== "tour") return;
    const step = this.steps[this.index];
    if (!step) return;
    const target = visibleTarget(step.target);
    if (!target) {
      this.drawCardSpot();
      return;
    }
    const spot = this.highlightFor(target, $("tour-card"));
    if (!spot) {
      this.hideSpot();
      this.drawCardSpot();
      return;
    }
    this.drawSpot(spot);
  }

  private blockBackgroundScroll(event: Event): void {
    if (this.mode !== "tour" && this.mode !== "tip") return;
    const node = event.target as HTMLElement | null;
    if (node?.closest(".tour-card, .tip-card")) return;
    event.preventDefault();
  }

  private schedulePlace(): void {
    const gen = ++this.placeGen;
    const settle = () => {
      if (gen !== this.placeGen || this.mode !== "tour") return;
      this.releaseBackground();
      this.place();
      this.lockBackground();
      this.refreshSpot();
    };
    requestAnimationFrame(() => requestAnimationFrame(settle));
    window.setTimeout(() => {
      if (gen !== this.placeGen || this.mode !== "tour") return;
      this.refreshSpot();
    }, 220);
  }

  private queuePlace(relayout = false): void {
    if (this.placing || !this.mode) return;
    window.clearTimeout(this.queued);
    this.queued = window.setTimeout(() => {
      if (this.mode === "tour") {
        if (this.backgroundLocked && !relayout) {
          this.refreshSpot();
          return;
        }
        this.releaseBackground();
        this.place();
        this.lockBackground();
        this.refreshSpot();
        return;
      }
      if (this.mode === "tip") {
        this.placeTip();
        return;
      }
      this.place();
    }, 80);
  }

  private place(): void {
    if (this.placing) return;
    this.placing = true;
    try {
      this.placeNow();
    } finally {
      this.placing = false;
    }
  }

  private placeNow(): void {
    if (this.mode === "tip") {
      this.placeTip();
      return;
    }
    if (this.mode !== "tour") return;
    const step = this.steps[this.index]!;
    const target = visibleTarget(step.target);
    const card = $("tour-card");
    if (!target) {
      this.clearHot();
      this.hideSpot();
      this.dockCard(card, null);
      this.reserve(null);
      this.drawCardSpot();
      return;
    }
    this.dockCard(card, null, "top");
    this.reserve(card);
    this.scrollTargetIntoView(target, card);
    this.markHot(target);
    let rect = target.getBoundingClientRect();
    if (rect.width < 4 || rect.height < 4) {
      this.hideSpot();
      this.drawCardSpot();
      return;
    }
    let spot = this.highlightFor(target, card);
    if (!spot) {
      this.hideSpot();
      this.drawCardSpot();
      return;
    }
    this.drawSpot(spot);
  }

  /** Keep a visible highlight when the docked card would otherwise erase the clip. */
  private fallbackSpot(rect: DOMRect): SpotBox | null {
    const margin = 8;
    const spot: SpotBox = {
      left: Math.max(margin, rect.left - 6),
      top: Math.max(margin, rect.top - 6),
      right: Math.min(window.innerWidth - margin, rect.right + 6),
      bottom: Math.min(window.innerHeight - margin, rect.bottom + 6),
    };
    if (spot.right - spot.left < 12 || spot.bottom - spot.top < 12) return null;
    return spot;
  }

  /** Move a mini tour onto the next step whose target is actually on screen. */
  private seekMiniTarget(direction: 1 | -1): boolean {
    while (this.index >= 0 && this.index < this.steps.length) {
      const step = this.steps[this.index]!;
      step.prepare?.();
      if (visibleTarget(step.target)) return true;
      this.index += direction;
    }
    if (direction < 0) {
      this.index = 0;
      return this.seekMiniTarget(1);
    }
    return false;
  }

  private placeTip(): void {
    const card = $("tip-card");
    const target = this.tipTarget ? visibleTarget(this.tipTarget) : null;
    if (!target) {
      this.dockCard(card, null, this.tipDock ?? undefined);
      this.reserve(card);
      return;
    }
    if (this.tipDock) {
      this.dockCard(card, boxOf(target), this.tipDock);
      this.reserve(card);
      return;
    }
    this.settle(card, target);
    const home = document.getElementById("home");
    const motors = document.getElementById("motors-off");
    const jogBlocked = this.tipTarget.includes("jog-pad") && [home, motors].some((node) => node && boxesOverlap(boxOf(card), boxOf(node), 4));
    if (jogBlocked || this.tipHitsControls(card)) {
      const other = jogBlocked || card.dataset.dock !== "top" ? "top" : "bottom";
      this.dockCard(card, boxOf(target), other);
      this.reserve(card);
      this.scrollIntoFreeBand(target, card);
      this.scrollClear(target, card);
      if (home && this.tipTarget.includes("jog-pad")) this.scrollIntoFreeBand(home, card);
    }
    if (boxesOverlap(boxOf(target), boxOf(card), 6)) this.scrollTargetClear(target, card);
    this.tipDock = card.dataset.dock === "top" ? "top" : "bottom";
  }

  private scrollTargetClear(target: HTMLElement, card: HTMLElement): void {
    if (getComputedStyle(target).position === "fixed") return;
    const spot = boxOf(target);
    const box = boxOf(card);
    if (!boxesOverlap(spot, box, 6)) return;
    if (card.dataset.dock === "top") {
      window.scrollBy({ top: spot.top - (box.bottom + 12), behavior: "auto" });
    } else {
      window.scrollBy({ top: spot.bottom - (box.top - 12), behavior: "auto" });
    }
  }

  private tipHitsControls(card: HTMLElement): boolean {
    const box = boxOf(card);
    const root = document.querySelector<HTMLElement>(".tab:not(.hidden)");
    if (!root) return false;
    return [...root.querySelectorAll<HTMLElement>("button, .jog-pad, canvas")].some((node) => {
      const rect = node.getBoundingClientRect();
      if (rect.width < 8 || rect.height < 8 || node.closest(".hidden")) return false;
      return boxesOverlap(box, { top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right }, 2);
    });
  }

  private freeBand(card: HTMLElement): { top: number; bottom: number } {
    const cardBox = boxOf(card);
    const flow = document.querySelector<HTMLElement>(".flow");
    const flowTop = flow && getComputedStyle(flow).visibility !== "hidden" ? flow.getBoundingClientRect().top : window.innerHeight;
    const top = card.dataset.dock === "top" ? cardBox.bottom + 12 : 12;
    const bottom = card.dataset.dock === "bottom" ? cardBox.top - 12 : Math.min(window.innerHeight - 16, flowTop - 10);
    return { top, bottom: Math.max(top + 48, bottom) };
  }

  private scrollTargetIntoView(target: HTMLElement, card: HTMLElement): void {
    if (getComputedStyle(target).position === "fixed") return;
    for (let pass = 0; pass < 4; pass += 1) {
      const band = this.freeBand(card);
      const rect = target.getBoundingClientRect();
      const before = window.scrollY;
      if (rect.height > band.bottom - band.top) window.scrollBy({ top: rect.top - band.top, behavior: "auto" });
      else if (rect.top < band.top) window.scrollBy({ top: rect.top - band.top, behavior: "auto" });
      else if (rect.bottom > band.bottom) window.scrollBy({ top: rect.bottom - band.bottom, behavior: "auto" });
      if (Math.abs(window.scrollY - before) < 1) break;
    }
  }

  private scrollIntoFreeBand(target: HTMLElement, card: HTMLElement): void {
    if (target.closest(".flow")) return;
    const band = this.freeBand(card);
    const topLimit = band.top;
    const bottomLimit = band.bottom;
    const rect = target.getBoundingClientRect();
    if (target.id === "place-guide") {
      window.scrollBy({ top: rect.top - topLimit, behavior: "auto" });
      const placed = target.getBoundingClientRect();
      if (placed.bottom > bottomLimit) window.scrollBy({ top: placed.bottom - bottomLimit, behavior: "auto" });
    } else if (rect.height > bottomLimit - topLimit) window.scrollBy({ top: rect.top - topLimit, behavior: "auto" });
    else if (rect.top < topLimit) window.scrollBy({ top: rect.top - topLimit, behavior: "auto" });
    else if (rect.bottom > bottomLimit) window.scrollBy({ top: rect.bottom - bottomLimit, behavior: "auto" });
    const again = target.getBoundingClientRect();
    if (again.height <= bottomLimit - topLimit && again.bottom > bottomLimit && again.top > topLimit) {
      window.scrollBy({ top: again.bottom - bottomLimit, behavior: "auto" });
    }
  }

  private settle(card: HTMLElement, target: HTMLElement): void {
    this.dockCard(card, boxOf(target));
    this.reserve(card);
    const landscape = document.documentElement.dataset.landscape === "on" && window.innerWidth > window.innerHeight;
    if (!landscape && getComputedStyle(target).position !== "fixed") {
      target.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "auto" });
    }
    this.dockCard(card, boxOf(target));
    this.reserve(card);
    this.scrollClear(target, card);
    this.dockCard(card, boxOf(target));
    this.reserve(card);
    this.scrollIntoFreeBand(target, card);
    if (boxesOverlap(boxOf(target), boxOf(card), 6)) {
      const flipped = card.dataset.dock === "top" ? "bottom" : "top";
      this.dockCard(card, boxOf(target), flipped);
      this.reserve(card);
      this.scrollClear(target, card);
      if (boxesOverlap(boxOf(target), boxOf(card), 6)) {
        const other = flipped === "top" ? "bottom" : "top";
        const first = this.overlapArea(target, card);
        this.dockCard(card, boxOf(target), other);
        this.reserve(card);
        if (this.overlapArea(target, card) > first) {
          this.dockCard(card, boxOf(target), flipped);
          this.reserve(card);
        }
      }
    }
    this.keepHotOnScreen(target);
  }

  private overlapArea(target: HTMLElement, card: HTMLElement): number {
    const a = boxOf(target);
    const b = boxOf(card);
    const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
    const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    return w > 0 && h > 0 ? w * h : 0;
  }

  private reserve(card: HTMLElement | null): void {
    const landscape = document.documentElement.dataset.landscape === "on" && window.innerWidth > window.innerHeight;
    if (landscape || !card || card.classList.contains("hidden")) {
      document.body.style.paddingTop = "";
      document.body.style.paddingBottom = "";
      document.body.classList.remove("coach-top", "coach-bottom");
      return;
    }
    const h = Math.ceil(card.getBoundingClientRect().height) + 20;
    document.body.classList.toggle("coach-top", card.dataset.dock === "top");
    document.body.classList.toggle("coach-bottom", card.dataset.dock !== "top");
    if (card.dataset.dock === "top") {
      document.body.style.paddingTop = `${h}px`;
      document.body.style.paddingBottom = "";
    } else {
      document.body.style.paddingTop = "";
      document.body.style.paddingBottom = `${h + 96}px`;
    }
  }

  private keepHotOnScreen(target: HTMLElement): void {
    if (!target.classList.contains("tour-hot-grow")) return;
    target.style.transform = "";
    const rect = target.getBoundingClientRect();
    let dx = 0;
    let dy = 0;
    if (rect.left < 8) dx = 8 - rect.left;
    if (rect.right > window.innerWidth - 8) dx = window.innerWidth - 8 - rect.right;
    if (rect.top < 8) dy = 8 - rect.top;
    if (rect.bottom > window.innerHeight - 18) dy = window.innerHeight - 18 - rect.bottom;
    if (rect.right > window.innerWidth - 12) dx = window.innerWidth - 12 - rect.right;
    target.style.transform = dx || dy ? `translate(${dx}px, ${dy}px) scale(1.18)` : "";
  }

  /** Highlight the on-screen slice of a tall target instead of dropping the box. */
  private visibleSlice(rect: DOMRect, card: HTMLElement): SpotBox | null {
    const cardBox = boxOf(card);
    const band = this.freeBand(card);
    const top = Math.max(12, rect.top - 6, band.top - 4);
    const bottom = Math.min(band.bottom, rect.bottom + 6, card.dataset.dock === "bottom" ? cardBox.top - 8 : band.bottom);
    const spot: SpotBox = {
      left: Math.max(12, rect.left - 6),
      top,
      right: Math.min(window.innerWidth - 12, rect.right + 6),
      bottom,
    };
    if (spot.bottom - spot.top < 24 || spot.right - spot.left < 24) return null;
    return spot;
  }

  private highlightFor(target: HTMLElement, card: HTMLElement): SpotBox | null {
    const rect = target.getBoundingClientRect();
    const onScreen = this.spotlight(rect, card, target.closest(".flow") !== null || getComputedStyle(target).position === "fixed");
    const spot = onScreen ?? this.visibleSlice(rect, card) ?? this.fallbackSpot(rect);
    if (!spot) return null;
    const stage = target.id === "place-guide" ? document.getElementById("preview-stage") : null;
    const stageEdge = stage && shownBox(stage) ? stage.getBoundingClientRect().top : null;
    const next = nextVisibleAfter(target);
    if (stageEdge == null && !next) return spot;
    const edge = stageEdge ?? next!.getBoundingClientRect().top;
    if (stageEdge == null && edge <= rect.bottom - 1) return spot;
    return clipSpotBefore(spot, edge);
  }

  private spotlight(rect: DOMRect, card: HTMLElement, keepFull = false): SpotBox | null {
    const pad = 8;
    const margin = 12;
    let spot: SpotBox = {
      left: rect.left - pad,
      top: rect.top - pad,
      right: rect.right + pad,
      bottom: rect.bottom + pad,
    };
    spot.left = Math.max(margin, spot.left);
    spot.top = Math.max(margin, spot.top);
    spot.right = Math.min(window.innerWidth - margin, spot.right);
    spot.bottom = Math.min(window.innerHeight - 4, spot.bottom);
    if (!keepFull) {
      const band = this.freeBand(card);
      spot.top = Math.max(spot.top, band.top - 8);
      spot.bottom = Math.min(band.bottom, rect.bottom + pad, spot.bottom);
    }
    const clipped = clipSpotAwayFromCard(spot, boxOf(card), 8);
    if (!clipped) return null;
    if (clipped.right - clipped.left < 12 || clipped.bottom - clipped.top < 12) return null;
    return clipped;
  }

  private paintSpot(node: HTMLElement, spot: SpotBox): void {
    node.classList.remove("off");
    node.style.opacity = "1";
    node.style.left = `${spot.left}px`;
    node.style.top = `${spot.top}px`;
    node.style.width = `${spot.right - spot.left}px`;
    node.style.height = `${spot.bottom - spot.top}px`;
  }

  private hole(spot: SpotBox): string {
    const x = spot.left;
    const y = spot.top;
    const w = spot.right - spot.left;
    const h = spot.bottom - spot.top;
    return `${x}px ${y}px, ${x}px ${y + h}px, ${x + w}px ${y + h}px, ${x + w}px ${y}px, ${x}px ${y}px`;
  }

  private cardSpot(): SpotBox {
    const rect = $("tour-card").getBoundingClientRect();
    const pad = 6;
    return {
      left: Math.max(4, rect.left - pad),
      top: Math.max(4, rect.top - pad),
      right: Math.min(window.innerWidth - 4, rect.right + pad),
      bottom: Math.min(window.innerHeight - 4, rect.bottom + pad),
    };
  }

  private drawCardSpot(): void {
    const card = $("tour-card");
    card.classList.add("tour-card-hot");
    this.paintSpot($("tour-spot-card"), this.cardSpot());
  }

  private drawSpot(spot: SpotBox): void {
    this.paintSpot($("tour-spot"), spot);
    this.drawCardSpot();
    const card = this.cardSpot();
    $("tour-dim").style.clipPath = `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${this.hole(spot)}, ${this.hole(card)})`;
  }

  private hideSpot(): void {
    for (const id of ["tour-spot", "tour-spot-card"]) {
      const node = document.getElementById(id);
      if (!node) continue;
      node.classList.add("off");
      node.style.opacity = "0";
      node.style.width = "0";
      node.style.height = "0";
    }
    $("tour-card").classList.remove("tour-card-hot");
    $("tour-dim").style.clipPath = "";
  }

  private dockCard(card: HTMLElement, spot: SpotBox | null, force?: "top" | "bottom"): void {
    const landscape = document.documentElement.dataset.landscape === "on" && window.innerWidth > window.innerHeight;
    if (landscape) {
      card.dataset.dock = "center";
      card.style.left = "50%";
      card.style.right = "auto";
      card.style.bottom = "auto";
      card.style.top = "50%";
      card.style.transform = "translate(-50%, -50%)";
      return;
    }
    card.style.transform = "";
    const tab = 88;
    const topSafe = Math.max(12, safeInset("top"));
    const leftSafe = Math.max(16, safeInset("left"));
    const rightSafe = Math.max(16, safeInset("right"));
    if (card.id === "tour-card") {
      card.dataset.dock = "top";
      card.style.left = `${leftSafe}px`;
      card.style.right = `${rightSafe}px`;
      card.style.bottom = "auto";
      card.style.top = `${topSafe}px`;
      return;
    }
    const cardH = card.offsetHeight || 180;
    const bottomTop = Math.max(topSafe, window.innerHeight - tab - cardH - safeInset("bottom"));
    const mid = spot ? (spot.top + spot.bottom) / 2 : 0;
    let side = force || (spot ? dockSide(mid, window.innerHeight) : "bottom");
    if (spot && !force) {
      const topBox = { top: topSafe, bottom: topSafe + cardH, left: leftSafe, right: window.innerWidth - rightSafe };
      const bottomBox = { top: bottomTop, bottom: bottomTop + cardH, left: leftSafe, right: window.innerWidth - rightSafe };
      const topHit = boxesOverlap(spot, topBox, 8);
      const bottomHit = boxesOverlap(spot, bottomBox, 8);
      if (side === "top" && topHit && !bottomHit) side = "bottom";
      if (side === "bottom" && bottomHit && !topHit) side = "top";
    }
    card.dataset.dock = side;
    card.style.left = `${leftSafe}px`;
    card.style.right = `${rightSafe}px`;
    card.style.bottom = "auto";
    card.style.top = `${side === "top" ? topSafe : bottomTop}px`;
  }

  private scrollClear(target: HTMLElement, card: HTMLElement): void {
    if (getComputedStyle(target).position === "fixed") return;
    const spot = boxOf(target);
    const box = boxOf(card);
    if (!boxesOverlap(spot, box, 8)) return;
    const free = card.dataset.dock === "top" ? window.innerHeight - 88 - (box.bottom + 12) : box.top - 12;
    if (spot.bottom - spot.top > free) return;
    if (card.dataset.dock === "top") {
      window.scrollBy({ top: spot.top - (box.bottom + 12), behavior: "auto" });
    } else {
      window.scrollBy({ top: spot.bottom - (box.top - 12), behavior: "auto" });
    }
  }

  private markHot(target: HTMLElement): void {
    if (this.hot !== target) {
      this.clearHot();
      const rect = target.getBoundingClientRect();
      const originX = rect.left < 20 ? "left" : rect.right > window.innerWidth - 20 ? "right" : "center";
      const originY = rect.bottom > window.innerHeight - 100 ? "bottom" : rect.top < 20 ? "top" : "center";
      target.style.transformOrigin = `${originX} ${originY}`;
      target.classList.add("tour-hot");
      const fits = this.mode !== "tour" && rect.width * 1.18 <= window.innerWidth - 24 && rect.height * 1.18 <= window.innerHeight - 24;
      if (fits && rect.height <= 140) target.classList.add("tour-hot-grow");
      this.hot = target;
    }
  }

  private clearHot(): void {
    if (this.hot) {
      this.hot.classList.remove("tour-hot", "tour-hot-grow");
      this.hot.style.transformOrigin = "";
      this.hot.style.transform = "";
    }
    this.hot = null;
    for (const node of document.querySelectorAll<HTMLElement>(".tour-hot")) {
      node.classList.remove("tour-hot", "tour-hot-grow");
      node.style.transformOrigin = "";
      node.style.transform = "";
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
    if (this.miniTour && !this.seekMiniTarget(-1)) {
      this.close(true);
      return;
    }
    this.showStep();
  }

  private close(mark: boolean): void {
    const mini = this.miniTour;
    if (mark && !mini) markTourSeen();
    this.mode = null;
    this.placeGen += 1;
    this.clearHot();
    this.hideSpot();
    this.reserve(null);
    document.body.classList.remove("tour-preview");
    $("tour").classList.add("hidden");
    document.body.classList.remove("tour-open");
    this.unlockBackground();
    if (mini) {
      const end = this.miniEnd;
      this.miniTour = false;
      this.miniEnd = null;
      if (this.mainSteps) {
        this.steps = this.mainSteps;
        this.mainSteps = null;
      }
      if (end) end();
      else if (this.lastFocus && !this.lastFocus.closest(".hidden")) this.lastFocus.focus({ preventScroll: true });
    } else {
      this.onFinish?.();
    }
  }

  private closeTip(): void {
    this.mode = null;
    this.placeGen += 1;
    this.tipDock = null;
    $("tip-card").classList.add("hidden");
    document.getElementById("tip-dim")?.classList.add("hidden");
    this.reserve(null);
    this.unlockBackground();
    this.lastFocus?.focus({ preventScroll: true });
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
