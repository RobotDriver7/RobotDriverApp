import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { reachable } from "../src/lib/envelope";
import { PARK_POSE } from "../src/lib/jog";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

describe("jog and navigation shell", () => {
  it("uses Home, Jog, Tools, Diagnostics, and Help as the root tabs", () => {
    expect(html).toMatch(/data-root="home"/);
    expect(html).toMatch(/data-root="jog"/);
    expect(html).toMatch(/data-root="tools"/);
    expect(html).toMatch(/data-root="diagnostics"/);
    expect(html).toMatch(/data-root="help"/);
    expect(html).not.toMatch(/>Arm</);
    expect(html).toMatch(/id="nav-back"/);
    expect(html).toMatch(/id="nav-crumb"/);
  });

  it("keeps diagnostics, park, estimate reset, and the no-camera note on the page", () => {
    expect(html).toMatch(/id="tab-diagnostics"/);
    expect(html).toMatch(/id="ble-diag-copy"/);
    expect(html).toMatch(/id="ble-diag-share"/);
    expect(html).toMatch(/id="test-connection-diag"/);
    expect(html).toMatch(/id="run-checks"/);
    expect(html).toMatch(/id="console"/);
    expect(html).toMatch(/id="park"/);
    expect(html).toMatch(/Reset position estimate/);
    expect(html).toMatch(/id="reach-map"/);
    expect(html).toMatch(/No camera picture: plug the camera's USB-C into this computer, or use corner registration/);
    expect(html).toMatch(/id="estop"/);
  });

  it("parks at a reachable mid-reach pose", () => {
    expect(reachable(PARK_POSE.x, PARK_POSE.y, PARK_POSE.z)).toBe(true);
  });
});
