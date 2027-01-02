import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");

describe("connect popup and laser-only mock", () => {
  it("opens on Laser and keeps Connect as a centered popup", () => {
    expect(html).not.toMatch(/id="tab-connect"/);
    expect(html).toMatch(/id="connect-sheet"/);
    expect(html).toMatch(/id="bluetooth"/);
    expect(html).toMatch(/id="connect-usb-arm"/);
    expect(html).toMatch(/id="connect-camera-usb"/);
    expect(html).toMatch(/id="link-chip"/);
    expect(css).toMatch(/\.connect-sheet \{/);
    expect(css).toMatch(/backdrop-filter: blur\(22px\)/);
    expect(css).toMatch(/grid-template-columns: repeat\(6/);
    expect(main).toMatch(/function beginHardwareConnect/);
    expect(main).toMatch(/showDisclaimer\(beginConnect\)/);
    expect(main).toMatch(/function autoDetectHardware/);
    expect(main).toMatch(/function setupCameraAfterArm/);
  });

  it("keeps Mock on Laser and asks Jog and AI to connect first", () => {
    const laser = html.slice(html.indexOf('id="tab-place"'), html.indexOf('id="tab-arm"'));
    expect(laser).toMatch(/id="mode-mock"/);
    expect(laser).toMatch(/id="mode-real"/);
    expect(html).toMatch(/id="jog-connect-prompt"/);
    expect(html).toMatch(/id="ai-connect-prompt"/);
    expect(html).toMatch(/Connect the arm first. Jog moves the real HUENIT/);
    expect(html).toMatch(/Connect the arm first. AI Models uses the real camera through the arm/);
    expect(main).toMatch(/if \(!realHardwareOpen\(\)\)/);
    expect(main).toMatch(/offerConnectPopup\("Connect the arm first. Jog moves the real HUENIT."\)/);
    expect(main).toMatch(/offerConnectPopup\("Connect the arm first. AI Models uses the real camera through the arm."\)/);
    expect(main).not.toMatch(/startMockMode\(\);\s*const started = Date.now\(\)/);
    expect(main).toMatch(/button\.closest\("#tab-arm"\)/);
    expect(main).toMatch(/function openLaserProject/);
    expect(main.slice(main.indexOf("function openLaserProject"), main.indexOf("function openAiProject"))).toMatch(/showTab\("place", "design"\)/);
    expect(main.slice(main.indexOf("function openLaserProject"), main.indexOf("function openAiProject"))).not.toMatch(/openTool\("sim-burn"/);
    expect(html).toMatch(/id="plug-mock-arm" class="hidden"/);
    expect(html).toMatch(/id="disconnect" class="hidden"/);
    expect(html).toMatch(/id="setup-open-connect" class="hidden"/);
    expect(html).toMatch(/id="teach-suggest" class="advanced-only"/);
    expect(main).toMatch(/function showLaserHome/);
    expect(main).toMatch(/open the design on Laser/);
    expect(html).toMatch(/id="baud"/);
    expect(html).toMatch(/class="note advanced-only">Camera ready/);
  });
});
