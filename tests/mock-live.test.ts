import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GcodeSession } from "../src/lib/session";
import { MockArmPort } from "../src/lib/mock-arm";
import { jogTapCommands, parseJogSpec } from "../src/lib/jog";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");

describe("mock and live", () => {
  it("forces Mock when the startup Connect popup is skipped", () => {
    expect(main).toMatch(/function forceMockAfterConnectSkip/);
    expect(main).toMatch(/if \(!mockHardwareOpen\(\)\) startMockMode\(\);/);
    expect(main).toMatch(/function closeConnectPopup[\s\S]*forceMockAfterConnectSkip/);
    expect(html).toMatch(/id="connect-sheet-close"/);
  });

  it("asks before switching to Live and never auto-switches from Mock", () => {
    expect(html).toMatch(/Arm connected\. Switch to Live\?/);
    expect(html).toMatch(/id="live-switch-yes"[^>]*>Switch</);
    expect(html).toMatch(/id="live-switch-stay"[^>]*>Stay in Mock</);
    expect(html).toMatch(/id="live-switch-sheet" class="connect-sheet live-switch-sheet/);
    expect(css).toMatch(/\.live-switch-card/);
    expect(main).toMatch(/function offerLiveSwitch/);
    expect(main).toMatch(/if \(mockHardwareOpen\(\) && !liveConnectRequested\)/);
    expect(main).toMatch(/offerLiveSwitch\(\)/);
    const prefer = main.slice(main.indexOf("async function preferRealArm"), main.indexOf("async function preferRealArm") + 700);
    expect(prefer).toMatch(/lastLink === "mock" && !liveConnectRequested/);
    expect(prefer).toMatch(/offerLiveSwitch\(\)/);
    expect(main).toMatch(/\$\("live-switch-yes"\)[\s\S]*liveConnectRequested = true/);
  });

  it("puts a fixed Mock/Live pill on Laser and Jog that does not cover Stop", () => {
    expect(html).toMatch(/id="mode-pill"/);
    expect(html).toMatch(/class="mode-pill hidden"/);
    expect(html).toMatch(/mode-pill-thumb/);
    expect(html).toMatch(/mode-pill-label/);
    expect(css).toMatch(/\.mode-pill \{[\s\S]*position: fixed;/);
    expect(css).toMatch(/\.mode-pill\[data-mode="mock"\] \{ background: #c62828; \}/);
    expect(css).toMatch(/\.mode-pill\[data-mode="live"\] \{ background: #1b7f4e; \}/);
    expect(css).toMatch(/\.mode-pill-thumb \{[\s\S]*transition: transform 0\.28s ease;/);
    expect(css).toMatch(/bottom: calc\(148px \+ env\(safe-area-inset-bottom\)\)/);
    expect(css).toMatch(/\.estop \{[\s\S]*bottom: calc\(84px \+ env\(safe-area-inset-bottom\)\)/);
    expect(main).toMatch(/navRoot === "laser" \|\| navRoot === "jog"/);
    expect(main).toMatch(/function showToolsPage[\s\S]*refreshModePill\(\)/);
    expect(main).toMatch(/function requestLiveMode/);
    expect(main).toMatch(/offerConnectPopup\("Live uses the real HUENIT. Connect the arm."\)/);
  });

  it("lets Jog move the simulated arm in Mock", async () => {
    expect(main).toMatch(/function jogHardwareReady\(\): boolean \{\s*return realHardwareOpen\(\) \|\| mockHardwareOpen\(\);/);
    expect(main).toMatch(/if \(jogTab && !jogHardwareReady\(\)\)/);
    expect(main).toMatch(/if \(!jogHardwareReady\(\)\)/);
    const port = new MockArmPort("stock", true);
    const session = new GcodeSession();
    await session.attach(port);
    const lines = jogTapCommands(parseJogSpec("X+"), 1, "smooth", { x: 0, y: 180, z: 0 });
    for (const line of lines) {
      const reply = await session.command(line, 2000);
      expect(reply.ok).toBe(true);
    }
    const pose = await session.command("M114", 2000);
    expect(pose.pose?.x).toBeGreaterThan(0);
    await session.detach();
  });
});
