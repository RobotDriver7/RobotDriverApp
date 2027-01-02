import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { boxesOverlap, clipSpotAwayFromCard, clipSpotBefore, dockSide, selectorParts } from "../src/lib/tutorial";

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
    expect(main).toMatch(/target: "#place-frame"/);
    expect(html).toMatch(/id="place-frame"/);
    expect(main).toMatch(/Leave the camera on the arm/);
    expect(main).not.toMatch(/The phone camera is not used/);
    expect(main).toMatch(/resetPageScroll/);
    const clipped = clipSpotBefore({ top: 295, bottom: 757, left: 16, right: 374 }, 747);
    expect(clipped).not.toBeNull();
    expect(clipped!.bottom).toBeLessThanOrEqual(745);
    expect(clipped!.bottom).toBeGreaterThan(739);
  });

  it("rings the tutorial card on every step with the same highlight", () => {
    const tutorial = readFileSync(new URL("../src/lib/tutorial.ts", import.meta.url), "utf8");
    const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
    expect(html).toMatch(/id="tour-spot-card"/);
    expect(tutorial).toMatch(/drawCardSpot/);
    expect(tutorial).toMatch(/tour-spot-card/);
    expect(css).toMatch(/tour-spot-glow/);
    expect(css).toMatch(/\.tour-spot-card/);
    expect(tutorial).toMatch(/preview-stage/);
  });

  it("drops a highlight that would be fully covered", () => {
    const spot = { top: 20, bottom: 80, left: 16, right: 80 };
    const card = { top: 12, bottom: 200, left: 16, right: 396 };
    expect(clipSpotAwayFromCard(spot, card)).toBeNull();
  });

  it("keeps the tour card fixed and scrolls the target before the highlight", () => {
    const tutorial = readFileSync(new URL("../src/lib/tutorial.ts", import.meta.url), "utf8");
    const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
    expect(css).toMatch(/\.tour-card \{ height: 268px;/);
    expect(tutorial).toMatch(/card\.id === "tour-card"/);
    expect(tutorial).toMatch(/scrollTargetIntoView/);
    expect(tutorial.indexOf("scrollTargetIntoView")).toBeLessThan(tutorial.indexOf("this.drawSpot"));
    expect(tutorial).not.toMatch(/window\.setTimeout\(run, reducedMotion\(\) \? 40 : 320\)/);
    expect(main).toMatch(/target: "#confirm-place"/);
    expect(html).toMatch(/id="confirm-place"/);
  });

  it("sends the mock tutorial back to Laser at the top", () => {
    expect(main).toMatch(/function finishMockTutorialOnHome/);
    expect(main).toMatch(/startMiniTour\(mockTutorialSteps\(\), \(\) => finishMockTutorialOnHome\(\)\)/);
    const end = main.slice(main.indexOf("function finishMockTutorialOnHome"), main.indexOf("function afterIntroSlides"));
    expect(end).toMatch(/showLaserHome\(\)/);
    expect(end).toMatch(/scrollTo\(\{ top: 0/);
    expect(end).not.toMatch(/scrollIntoView/);
  });

  it("points the Mock or Live tutorial step at the Laser tab", () => {
    expect(main).toMatch(/id: "connect", target: "#mode-switch"/);
    expect(main).toMatch(/prepare: \(\) => showLaserHome\(\)/);
    expect(main).not.toMatch(/data-root='connect'/);
    expect(html).toMatch(/id="mode-switch"/);
    expect(html.indexOf('id="home-hero"')).toBeGreaterThan(html.indexOf('id="tab-place"'));
    expect(html.indexOf('id="home-hero"')).toBeLessThan(html.indexOf('id="laser-projects-link"'));
  });
});
