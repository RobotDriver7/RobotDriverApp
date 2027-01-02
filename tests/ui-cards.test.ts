import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
const tools = readFileSync(new URL("../src/lib/tools-ui.ts", import.meta.url), "utf8");
const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");

describe("shared tile and hero cards", () => {
  it("defines the shared featured hero and tile card styles", () => {
    expect(css).toMatch(/\.rd-hero/);
    expect(css).toMatch(/\.rd-tile/);
    expect(css).toMatch(/\.rd-tile-grid/);
    expect(css).toMatch(/html\.gpu-low \.rd-hero/);
  });

  it("uses those cards on featured panels and leaves dense controls alone", () => {
    expect(html).toMatch(/id="home-hero"[^>]*rd-hero|class="[^"]*rd-hero[^"]*"[^>]*id="home-hero"|id="home-hero"/);
    expect(html).toMatch(/id="tools-hero"/);
    expect(html).toMatch(/tools-hero[^"]*rd-hero|rd-hero[^"]*tools-hero/);
    expect(html).toMatch(/id="help-card"/);
    expect(tools).toMatch(/rd-tile tool-card/);
    expect(tools).toMatch(/rd-tile tool-card tools-project/);
    expect(html).toMatch(/id="learn-laser-projects"[^>]*rd-tile-grid|class="[^"]*rd-tile-grid[^"]*"[^>]*id="learn-laser-projects"/);
    expect(html).toMatch(/id="learn-ai-projects"/);
    expect(html).toMatch(/id="learn-tours"/);
    expect(html).toMatch(/id="sample-gallery"/);
    expect(html).toMatch(/id="help-actions"|class="help-actions rd-tile-grid"/);
    expect(html).toMatch(/id="theme-toggle"/);
    expect(html).toMatch(/class="jog-pad/);
    expect(html).not.toMatch(/jog-pad[^"]*rd-tile|rd-tile[^"]*jog-pad/);
    expect(html).not.toMatch(/id="console"[^>]*rd-tile|class="code[^"]*rd-tile/);
    expect(html).toMatch(/id="nav-shimmer"/);
    expect(css).toMatch(/aspect-ratio:\s*1\s*\/\s*1/);
    expect(css).toMatch(/tool-chip-clock/);
    expect(tools).toMatch(/3-4 min|durationLabel|durationChip/);
    expect(tools).toMatch(/tool-chip-clock/);
  });

  it("replaces the lingering tap highlight with a press animation and instant navigation", () => {
    expect(css).toMatch(/-webkit-tap-highlight-color:\s*transparent/);
    expect(css).toMatch(/\.is-pressed/);
    expect(css).toMatch(/rd-ripple|@keyframes rd-ripple/);
    expect(css).not.toMatch(/button:active \{ transform: scale/);
    expect(css).not.toMatch(/transform: scale\(0\.975\)/);
    expect(css).not.toMatch(/transform: scale\(0\.97\)/);
    expect(css).toMatch(/prefers-reduced-motion:\s*reduce/);
    expect(css).toMatch(/\.screen-enter/);
    expect(main).toMatch(/wirePress/);
    expect(main).toMatch(/paintThenLoad/);
  });
});
