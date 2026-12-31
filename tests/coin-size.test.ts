import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  coinDiameterMm,
  coinPixelToArm,
  detectCoins,
  measureWithCoins,
  renderCoinScene,
  scaleFromCoin,
} from "../src/lib/coin-size";
import { GUIDED_PROJECTS, TOOL_CARDS } from "../src/lib/tools-catalog";
import { TEACH_CLASSES } from "../src/lib/teach-dataset";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

describe("coin sizing", () => {
  it("lists the known coins and ships the coin tools", () => {
    expect(coinDiameterMm("usd-quarter", 0)).toBe(24.26);
    expect(coinDiameterMm("usd-nickel", 0)).toBe(21.21);
    expect(coinDiameterMm("usd-penny", 0)).toBe(19.05);
    expect(coinDiameterMm("usd-dime", 0)).toBe(17.91);
    expect(coinDiameterMm("eur-1", 0)).toBe(23.25);
    expect(coinDiameterMm("eur-2", 0)).toBe(25.75);
    expect(coinDiameterMm("gbp-1", 0)).toBe(23.43);
    expect(coinDiameterMm("cad-1", 0)).toBe(26.5);
    expect(coinDiameterMm("custom", 30)).toBe(30);
    expect(html).toMatch(/Size with a coin/);
    expect(html).toMatch(/id="coin-detect"/);
    expect(html).toMatch(/Quick re-locate/);
    expect(TOOL_CARDS.some((card) => card.id === "coin")).toBe(true);
    expect(GUIDED_PROJECTS.some((project) => project.title === "Size it with a coin")).toBe(true);
    expect(TEACH_CLASSES).toContain("coin");
    expect(html).toMatch(/id="teach-coin-examples"/);
  });

  it("detects a quarter, recovers scale, and measures the workpiece", () => {
    const image = renderCoinScene({ diameterMm: 24.26, mmPerPx: 0.28, workpieceMm: { width: 76, height: 76, angleDeg: 12 } });
    const coins = detectCoins(image);
    expect(coins.length).toBeGreaterThan(0);
    const scale = scaleFromCoin(coins[0]!, 24.26);
    expect(scale.mmPerPx).toBeGreaterThan(0.22);
    expect(scale.mmPerPx).toBeLessThan(0.34);
    const measured = measureWithCoins(image, 24.26);
    expect(measured).not.toBeNull();
    expect(measured!.mode).toBe("one-coin");
    expect(measured!.workpiece).not.toBeNull();
    expect(measured!.workpiece!.widthMm).toBeGreaterThan(64);
    expect(measured!.workpiece!.widthMm).toBeLessThan(90);
    expect(measured!.workpiece!.heightMm).toBeGreaterThan(64);
    expect(measured!.workpiece!.heightMm).toBeLessThan(90);
  });

  it("uses ellipse fit for a tilted coin and two coins for spacing", () => {
    const tilted = renderCoinScene({ diameterMm: 24.26, mmPerPx: 0.28, tiltDeg: 28, coinAngleDeg: 10 });
    const coins = detectCoins(tilted);
    expect(coins.length).toBeGreaterThan(0);
    expect(coins[0]!.ellipse.minorPx / coins[0]!.ellipse.majorPx).toBeLessThan(0.96);
    const scale = scaleFromCoin(coins[0]!, 24.26);
    expect(scale.tiltDeg).toBeGreaterThan(8);

    const pair = renderCoinScene({ coins: 2, spacingMm: 48, mmPerPx: 0.28, diameterMm: 24.26 });
    const measured = measureWithCoins(pair, 24.26, 48);
    expect(measured?.mode).toBe("two-coin");
    expect(measured?.spacingMm).toBe(48);
    expect(measured!.scale.mmPerPx).toBeGreaterThan(0.22);
    expect(measured!.scale.mmPerPx).toBeLessThan(0.34);
    expect(measured!.baselineDeg).not.toBeNull();
  });

  it("maps a coin-scaled pixel with the arm pose", () => {
    const arm = coinPixelToArm(
      { x: 320, y: 240 },
      { width: 640, height: 480 },
      { x: 0, y: 180 },
      { mmPerPx: 0.28, tiltDeg: 0, planeAngleDeg: 0, diameterMm: 24.26 },
      0,
    );
    expect(arm.x).toBeCloseTo(0, 5);
    expect(arm.y).toBeCloseTo(180, 5);
    const shifted = coinPixelToArm(
      { x: 420, y: 240 },
      { width: 640, height: 480 },
      { x: 0, y: 180 },
      { mmPerPx: 0.28, tiltDeg: 0, planeAngleDeg: 0, diameterMm: 24.26 },
      0,
    );
    expect(shifted.x).toBeCloseTo(28, 5);
  });
});
