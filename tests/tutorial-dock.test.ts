import { describe, expect, it } from "vitest";
import { boxesOverlap, clipSpotAwayFromCard, dockSide } from "../src/lib/tutorial";

describe("tutorial card docking", () => {
  it("docks the card on the side away from the highlight", () => {
    expect(dockSide(120, 915)).toBe("bottom");
    expect(dockSide(700, 915)).toBe("top");
  });

  it("clips a highlight so the card does not cover it", () => {
    const spot = { top: 40, bottom: 400, left: 16, right: 396 };
    const card = { top: 12, bottom: 210, left: 16, right: 396 };
    expect(boxesOverlap(spot, card)).toBe(true);
    const clipped = clipSpotAwayFromCard(spot, card);
    expect(clipped).not.toBeNull();
    expect(clipped!.top).toBeGreaterThanOrEqual(card.bottom);
    expect(boxesOverlap(clipped!, card, 0)).toBe(false);
  });

  it("drops a highlight that would be fully covered", () => {
    const spot = { top: 20, bottom: 80, left: 16, right: 80 };
    const card = { top: 12, bottom: 200, left: 16, right: 396 };
    expect(clipSpotAwayFromCard(spot, card)).toBeNull();
  });
});
