import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { boxesOverlap, clipSpotAwayFromCard, dockSide, selectorParts } from "../src/lib/tutorial";

const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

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

  it("keeps the placement tutorial on the controls above the mat canvas", () => {
    expect(selectorParts("#place-guide, #preview-card")).toEqual(["#place-guide", "#preview-card"]);
    expect(html).toMatch(/id="place-guide"/);
    expect(html.indexOf('id="place-guide"')).toBeLessThan(html.indexOf('id="preview-stage"'));
    expect(html.indexOf('id="show-map"')).toBeLessThan(html.indexOf('id="preview-stage"'));
    expect(main).toMatch(/target: "#place-guide"/);
    expect(main).toMatch(/Leave the camera on the arm/);
    expect(main).not.toMatch(/The phone camera is not used/);
    expect(main).toMatch(/resetPageScroll/);
  });

  it("drops a highlight that would be fully covered", () => {
    const spot = { top: 20, bottom: 80, left: 16, right: 80 };
    const card = { top: 12, bottom: 200, left: 16, right: 396 };
    expect(clipSpotAwayFromCard(spot, card)).toBeNull();
  });
});
