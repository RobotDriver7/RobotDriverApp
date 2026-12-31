import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { sampleMask } from "../src/lib/design-mask";
import {
  burnEnergy,
  createSimBurn,
  materialById,
  maxDepth,
  paintSimBurn,
  simDirty,
  simProgress,
  stepSimBurn,
  strokesFromPath,
} from "../src/lib/sim-burn";

describe("sim burn", () => {
  it("burns deeper with more power and less speed", () => {
    const wood = materialById("wood");
    expect(burnEnergy(90, 1200, wood)).toBeGreaterThan(burnEnergy(30, 1200, wood));
    expect(burnEnergy(70, 800, wood)).toBeGreaterThan(burnEnergy(70, 2400, wood));
    expect(burnEnergy(70, 1800, materialById("paper"))).toBeGreaterThan(burnEnergy(70, 1800, materialById("marble")));
  });

  it("follows a toolpath and finishes the mark", () => {
    const mask = sampleMask(64, 48);
    const state = createSimBurn(mask, 70, 1800);
    expect(state.strokes.length).toBeGreaterThan(8);
    expect(simProgress(state)).toBe(0);
    while (state.stroke < state.strokes.length) stepSimBurn(state, materialById("wood"), 12);
    expect(simProgress(state)).toBe(1);
    expect(maxDepth(state)).toBeGreaterThan(0.05);

    const path = strokesFromPath([
      { x0: 0, y0: 0, x1: 10, y1: 0, burn: true, power: 0.8, speed: 1200 },
      { x0: 10, y0: 0, x1: 10, y1: 8, burn: false, power: 0, speed: 3000 },
      { x0: 10, y0: 8, x1: 0, y1: 8, burn: true, power: 0.4, speed: 2000 },
    ], 64, 48);
    expect(path).toHaveLength(3);
    expect(path[0]?.burn).toBe(true);
    expect(path[1]?.burn).toBe(false);
    expect(path[0]!.power).toBeGreaterThan(path[2]!.power);
  });

  it("marks the dirty area and paints a darker burn at higher power", () => {
    const mask = sampleMask(48, 36);
    const soft = createSimBurn(mask, 25, 3200);
    const hard = createSimBurn(mask, 90, 900);
    while (soft.stroke < soft.strokes.length) stepSimBurn(soft, materialById("wood"), 8);
    while (hard.stroke < hard.strokes.length) stepSimBurn(hard, materialById("wood"), 8);
    expect(simDirty(hard)).toBe(true);
    expect(maxDepth(hard)).toBeGreaterThan(maxDepth(soft));
    const softPx = new Uint8ClampedArray(soft.width * soft.height * 4);
    const hardPx = new Uint8ClampedArray(hard.width * hard.height * 4);
    paintSimBurn(soft, materialById("wood"), softPx);
    paintSimBurn(hard, materialById("wood"), hardPx);
    const mid = (Math.floor(hard.height / 2) * hard.width + Math.floor(hard.width / 2)) * 4;
    expect(hardPx[mid]!).toBeLessThan(softPx[mid]!);
  });

  it("is listed as Sim Burn and Make 3D, and the practice burn never homes the arm", () => {
    const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
    const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
    expect(html).toMatch(/id="sim-burn-card"/);
    expect(html).toMatch(/Perfect!/);
    expect(html).toMatch(/Share image/);
    expect(html).toMatch(/Burn it for real/);
    expect(html).toMatch(/id="make3d-card"/);
    expect(html).toMatch(/Share or download STL/);
    expect(main).toMatch(/mock-sim/);
    expect(main).toMatch(/mock-make3d/);
    expect(main).toMatch(/burnForReal: \(\) => showTab\("run", "burn"\)/);
    const sim = readFileSync(new URL("../src/lib/sim-tools-ui.ts", import.meta.url), "utf8");
    expect(sim).not.toMatch(/G28/);
    expect(sim).not.toMatch(/getUserMedia|phone camera/i);
  });
});
