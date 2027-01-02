import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
const tutorial = readFileSync(new URL("../src/lib/tutorial.ts", import.meta.url), "utf8");
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

describe("landscape layout", () => {
  it("keeps tile grids full width with square tiles and safe-area insets", () => {
    expect(html).toMatch(/viewport-fit=cover/);
    expect(css).toMatch(/safe-area-inset-top/);
    expect(css).toMatch(/safe-area-inset-left/);
    expect(css).toMatch(/safe-area-inset-right/);
    expect(css).toMatch(/\.appbar \{[\s\S]*top: env\(safe-area-inset-top/);
    expect(css).toMatch(/repeat\(5, minmax\(0, 1fr\)\)/);
    expect(css).toMatch(/repeat\(6, minmax\(0, 1fr\)\)/);
    expect(css).toMatch(/max-height: 520px/);
    expect(css).toMatch(/aspect-ratio:\s*1\s*\/\s*1/);
    expect(css).toMatch(/html\[data-landscape="on"\] \.connect-choices/);
    expect(css).not.toMatch(/html\[data-landscape="on"\] \.tab:not\(\.hidden\) \{\s*display: grid;\s*grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1fr\)/);
  });

  it("uses two panes for Laser and Jog and centers landscape popups", () => {
    expect(html).toMatch(/id="laser-side"/);
    expect(css).toMatch(/#laser-side \{ display: contents; \}/);
    expect(css).toMatch(/#tab-place:not\(\.hidden\)/);
    expect(css).toMatch(/#laser-side \{[\s\S]*overflow: auto/);
    expect(css).toMatch(/body:has\(#estop:not\(\.hidden\)\) #tab-place/);
    expect(css).toMatch(/html\[data-landscape="on"\] body:has\(#estop:not\(\.hidden\)\) #tab-place/);
    expect(css).toMatch(/#tab-arm:not\(\.hidden\)/);
    expect(css).toMatch(/#jog-card/);
    expect(css).toMatch(/#laser-card/);
    expect(css).toMatch(/html\[data-landscape="on"\] \.tour-card/);
    expect(css).toMatch(/html\[data-landscape="on"\] #jog-card \{[\s\S]*overflow: hidden/);
    expect(css).toMatch(/html\[data-landscape="on"\] #jog-card > \.jog-home-row \{ grid-column: 2; grid-row: 3; align-self: end; \}/);
    expect(css).toMatch(/html\[data-landscape="on"\] \.xy-pad,[\s\S]*width: 112px;/);
    expect(css).toMatch(/padding-bottom: calc\(196px \+ env\(safe-area-inset-bottom/);
    expect(css).toMatch(/html\[data-landscape="on"\] #laser-side \.rd-tile-grid/);
    expect(css).toMatch(/html\[data-landscape="on"\] \.jog-home-row/);
    expect(css).toMatch(/html\[data-landscape="on"\] \.connect-choices > \.rd-tile/);
    expect(css).toMatch(/html\[data-landscape="on"\] #tools-sections/);
    expect(css).toMatch(/html\[data-landscape="on"\] #ai-project-grid \{ order: 1; \}/);
    expect(css).toMatch(/html\[data-landscape="on"\] #tab-help \.help-actions \{ display: contents; \}|#tab-help \.help-actions \{ display: contents; \}/);
    expect(css).toMatch(/html\[data-landscape="on"\] #ai-hero\.coin-open #ai-coin-panel/);
    expect(css).toMatch(/\.help-actions #android-download \{ margin-top: 0; \}/);
    expect(css).toMatch(/html\[data-landscape="on"\] #burn-side \{[\s\S]*display: flex;/);
    expect(css).toMatch(/html\[data-landscape="on"\] #tab-run \.progress-ring \{ width: 32px; height: 32px; \}/);
    expect(css).toMatch(/html\[data-landscape="on"\] #laser-side \.rd-tile \{/);
    expect(css).toMatch(/html\[data-landscape="on"\] #laser-projects-link \{ display: none; \}/);
    expect(css).toMatch(/body\.tour-open \.mode-pill/);
    expect(css).toMatch(/html\[data-landscape="on"\] \.appbar \{[\s\S]*top: 0;/);
    expect(css).toMatch(/translate\(-50%, -50%\)/);
    expect(tutorial).toMatch(/dataset\.dock = "center"/);
    expect(tutorial).toMatch(/translate\(-50%, -50%\)/);
    expect(tutorial).toMatch(/safeInset\("top"\)/);
  });
});
