import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { durationFromChip, durationLabel } from "../src/lib/tools-ui";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
const tools = readFileSync(new URL("../src/lib/tools-ui.ts", import.meta.url), "utf8");

describe("square tile lists", () => {
  it("turns project, lesson, option, and menu lists into the Camera and Teach tile grid", () => {
    expect(html).toMatch(/id="learn-laser-projects"[^>]*class="[^"]*rd-tile-grid|class="[^"]*rd-tile-grid[^"]*"[^>]*id="learn-laser-projects"/);
    expect(html).toMatch(/id="learn-ai-projects"/);
    expect(html).toMatch(/id="learn-tours"/);
    expect(html).toMatch(/id="ai-project-grid"/);
    expect(html).toMatch(/id="sample-gallery"/);
    expect(html).toMatch(/class="help-actions rd-tile-grid"/);
    expect(html).toMatch(/class="saved-work rd-tile-grid"/);
    expect(html).toMatch(/class="import-actions rd-tile-grid"/);
    expect(html).toMatch(/class="source-tiles rd-tile-grid"/);
    expect(html).toMatch(/id="learn-hero"/);
    expect(html).toMatch(/id="tools-hero"/);
    expect(html).toMatch(/id="laser-projects-link"/);
    expect(html).toMatch(/id="ai-projects-link"/);
    expect(css).toMatch(/grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
    expect(css).toMatch(/aspect-ratio:\s*1\s*\/\s*1/);
    expect(tools).toMatch(/toolIcon/);
    expect(tools).toMatch(/durationChip/);
    expect(durationLabel(3)).toBe("3-4 min");
    expect(durationFromChip("Easy · 5 min")).toBe("5-6 min");
  });

  it("leaves jog, sliders, and logs as dense controls", () => {
    expect(html).toMatch(/class="jog-pad/);
    expect(html).toMatch(/id="power"/);
    expect(html).toMatch(/id="console"/);
    expect(html).not.toMatch(/jog-pad[^"]*rd-tile/);
    expect(css).toMatch(/\.jog-pad/);
  });
});
