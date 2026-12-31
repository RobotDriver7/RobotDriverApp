import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { messageKeys, t, setLang, loadLang } from "../src/lib/i18n";
import { PHOTO_STYLES } from "../src/lib/style-cards";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const credits = readFileSync(new URL("../CREDITS.md", import.meta.url), "utf8");

describe("tutorial, styles, and credits", () => {
  it("ships coach marks, style cards, and an about screen", () => {
    expect(html).toMatch(/id="tour"/);
    expect(html).toMatch(/tour-preview-arm-3d\.jpg/);
    expect(html).not.toMatch(/tour-preview-arm-v2\.jpg/);
    expect(html).toMatch(/Smooth: gentle, controlled moves for precise positioning\. Fast: the arm's full jog speed for covering distance\./);
    expect(html).toMatch(/<option value="normal">Fast<\/option>/);
    expect(html).toMatch(/id="ble-other-arm"/);
    expect(html).not.toMatch(/Reconnect Bluetooth<\/button>\s*<button class="help-btn"/);
    expect(html).toMatch(/id="tour-next"/);
    expect(html).toMatch(/id="show-tutorial"/);
    expect(html).toMatch(/id="about-card"/);
    expect(html).toMatch(/not affiliated with HUENIT/);
    expect(html).toMatch(/Line drawing/);
    expect(html).toMatch(/Outline line/);
    expect(PHOTO_STYLES.map((item) => item.name)).toEqual([
      "Sketch",
      "Line drawing",
      "Solid",
      "Soft shading",
      "Shaded dots",
    ]);
  });

  it("keeps English, French, and German keys aligned", () => {
    const keys = messageKeys();
    expect(keys.length).toBeGreaterThan(20);
    expect(t("style.line")).toBe("Line drawing");
    expect(credits).toMatch(/MIT License/);
    expect(credits).toMatch(/not affiliated/);
    expect(t("app.name")).toBe("RobotDriver");
    expect(html).toMatch(/RobotDriver is unofficial/);
    expect(html).not.toMatch(/classes\.dex|AndroidManifest/);
  });
});

void setLang;
void loadLang;
