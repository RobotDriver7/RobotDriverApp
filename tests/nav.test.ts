import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { reachable } from "../src/lib/envelope";
import { HOME_SAFE_POSE } from "../src/lib/protocol";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

describe("jog and navigation shell", () => {
  it("uses Laser, Jog, AI Models, Tools, Learn, and Help as the root tabs", () => {
    expect(html).toMatch(/data-root="laser"/);
    expect(html).toMatch(/data-root="jog"/);
    expect(html).toMatch(/data-root="ai"/);
    expect(html).toMatch(/data-root="tools"/);
    expect(html).toMatch(/data-root="learn"/);
    expect(html).not.toMatch(/data-root="connect"/);
    expect(html).toMatch(/data-root="help"/);
    expect(html).not.toMatch(/data-root="home"/);
    const nav = html.slice(html.indexOf('aria-label="Main"'));
    const roots = [...nav.matchAll(/data-root="([^"]+)"/g)].map((match) => match[1]);
    expect(roots).toEqual(["laser", "jog", "ai", "tools", "learn", "help"]);
    expect(html).toMatch(/id="tab-place" class="tab"/);
    expect(html).toMatch(/data-root="laser" class="active"/);
    expect(html).not.toMatch(/data-root="diagnostics"/);
    expect(html).toMatch(/id="open-diagnostics"/);
    expect(html).toMatch(/id="tab-learn"/);
    expect(html).not.toMatch(/>Arm</);
    expect(html).toMatch(/id="nav-back"/);
    expect(html).toMatch(/id="nav-crumb"/);
  });

  it("keeps diagnostics, park, estimate reset, and the no-camera note on the page", () => {
    expect(html).toMatch(/id="tab-diagnostics"/);
    expect(html).toMatch(/id="ble-diag-copy"/);
    expect(html).toMatch(/id="ble-diag-share"/);
    expect(html).toMatch(/id="ble-diag-clear"/);
    expect(html).toMatch(/id="ble-listen"/);
    expect(html).toMatch(/id="ble-listen-cmd"/);
    expect(html).toMatch(/id="test-connection-diag"/);
    expect(html).toMatch(/id="run-checks"/);
    expect(html).toMatch(/id="console"/);
    expect(html).not.toMatch(/id="park"/);
    expect(html).toMatch(/id="connect-usb-phone"/);
    expect(html).toMatch(/id="timed-chip"/);
    expect(html).toMatch(/id="teach-inner"/);
    expect(html).toMatch(/id="reach-caption"/);
    expect(html).toMatch(/id="home"/);
    expect(html).toMatch(/Reset position estimate/);
    expect(html).toMatch(/id="reach-map"/);
    expect(html).toMatch(/No camera picture. Line the piece up with the printed grid, then place it at the matching spot on the mat map/);
    expect(html).toMatch(/data-kind="triangle"/);
    expect(html).toMatch(/data-kind="oval"/);
    expect(html).toMatch(/id="manual-unit"/);
    expect(html).not.toMatch(/Use phone camera instead[\s\S]*Place without a camera picture/);
    expect(html).toMatch(/id="estop"/);
    expect(html).toMatch(/id="jog-stop"/);
    expect(html).toMatch(/id="allow-landscape"/);
    expect(html).toMatch(/id="setup-scan" class="hidden"/);
    expect(readFileSync(new URL("../src/main.ts", import.meta.url), "utf8")).not.toMatch(/getUserMedia/);
    expect(html).toMatch(/<h1[^>]*>RobotDriver<\/h1>/);
    expect(html).toMatch(/og:title" content="RobotDriver"/);
    expect(html).toMatch(/id="splash"/);
    expect(html).toMatch(/id="home-still"/);
    expect(html).toMatch(/id="burn-sim"/);
    expect(html).toMatch(/id="disclaimer-sheet"/);
    expect(html).toMatch(/id="caution-sheet"/);
    expect(html).toMatch(/id="mode-mock"/);
    expect(html).toMatch(/Replay mock tutorial/);
    expect(html).toMatch(/id="place-reset"/);
    expect(html).toMatch(/id="place-overlay"/);
    expect(html).toMatch(/Camera photo/);
    expect(html).toMatch(/details class="why"/);
    expect(html).toMatch(/id="sample-gallery"/);
    expect(html).toMatch(/id="design-guide"/);
    expect(html).toMatch(/id="focus-strip-card"/);
    expect(html).toMatch(/Not sure\? Run a focus test/);
    expect(html).toMatch(/id="make-snowflake"/);
    expect(html).not.toMatch(/<p class="eyebrow">HUENIT<\/p>/);
    expect(html).toMatch(/id="status-pill"/);
    expect(html).toMatch(/id="material-cards"/);
    expect(html).toMatch(/id="allow-ble"/);
    expect(html).toMatch(/id="ble-perm-check"/);
    expect(html).toMatch(/Bluetooth permissions/);
  });

  it("homes to a reachable raised pose", () => {
    expect(reachable(HOME_SAFE_POSE.x, HOME_SAFE_POSE.y, HOME_SAFE_POSE.z)).toBe(true);
  });
});
