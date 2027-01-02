import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GUIDED_PROJECTS, TOOL_CARDS } from "../src/lib/tools-catalog";
import { TOOL_TOURS, guidedTourDefs, toolTourDefs } from "../src/lib/tool-tours";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");

function idsIn(selector: string): string[] {
  return [...selector.matchAll(/#([A-Za-z0-9_-]+)/g)].map((match) => match[1]!);
}

describe("tool tours", () => {
  it("gives every tool and guided project a specific tour with real targets", () => {
    for (const card of TOOL_CARDS) {
      const steps = toolTourDefs(card.id);
      expect(steps.length, card.id).toBeGreaterThan(0);
      for (const step of steps) {
        expect(step.title).not.toMatch(/Try the controls/);
        expect(step.body).not.toMatch(/Use the main button/);
        expect(step.body.length).toBeGreaterThan(24);
        expect(step.target).not.toBe("#tools-index");
        for (const id of idsIn(step.target)) {
          expect(html, `${card.id} ${step.id} ${id}`).toMatch(new RegExp(`id="${id}"`));
        }
      }
    }
    for (const project of GUIDED_PROJECTS) {
      const steps = guidedTourDefs(project.tools);
      expect(steps.length).toBeGreaterThan(project.tools.length - 1);
      expect(steps.every((step) => step.target !== "#tools-index")).toBe(true);
    }
    expect(TOOL_TOURS.placement?.map((step) => step.target)).toEqual(["#auto-position", "#place-frame", "#run"]);
  });

  it("does not start a tool tour from a page change, and lands the main tutorial on Laser", () => {
    const showTools = main.slice(main.indexOf("function showToolsPage"), main.indexOf("function showRoot"));
    expect(showTools).not.toMatch(/maybeToolTour/);
    expect(main).toMatch(/function finishTutorialOnHome/);
    expect(main).toMatch(/showRoot\("laser"\)/);
    expect(main).not.toMatch(/showTab\("connect"\)/);
    expect(main).not.toMatch(/Use the main button on this page/);
    expect(main).not.toMatch(/Try the controls/);
  });
});
