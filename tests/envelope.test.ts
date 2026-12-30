import { describe, expect, it } from "vitest";
import {
  BASE_SWEEP_DEG,
  azimuthDeg,
  firstUnreachable,
  radiusBandAt,
  reachable,
  sampleEnvelope,
} from "../src/lib/envelope";

describe("HUENIT work envelope", () => {
  it("accepts the official home pose and a typical laser job", () => {
    expect(reachable(0, 180, 0)).toBe(true);
    expect(reachable(0, 200, 60)).toBe(true);
    expect(reachable(-20, 180, 0)).toBe(true);
    expect(reachable(20, 220, 0)).toBe(true);
  });

  it("rejects poses that are too close, too far, or in the rear dead wedge", () => {
    expect(reachable(0, 80, 0)).toBe(false);
    expect(reachable(0, 400, 0)).toBe(false);
    expect(reachable(0, -200, 0)).toBe(false);
    const farSide = 200;
    const az = (170 * Math.PI) / 180;
    expect(reachable(farSide * Math.sin(az), farSide * Math.cos(az), 0)).toBe(false);
  });

  it("uses the official 0.98 rear limit, about 337 degrees, not a 220 degree brochure sector", () => {
    expect(BASE_SWEEP_DEG).toBeGreaterThan(330);
    expect(BASE_SWEEP_DEG).toBeLessThan(340);
    const az = (160 * Math.PI) / 180;
    expect(reachable(200 * Math.sin(az), 200 * Math.cos(az), 0)).toBe(true);
    expect(Math.abs(azimuthDeg(0, 180))).toBeLessThan(0.01);
  });

  it("changes inner and outer radius with Z", () => {
    const low = radiusBandAt(0);
    const high = radiusBandAt(60);
    expect(low).not.toBeNull();
    expect(high).not.toBeNull();
    expect(low!.inner).toBeLessThan(high!.inner);
    expect(low!.outer).toBeGreaterThan(high!.outer);
    expect(sampleEnvelope(0).length).toBeGreaterThan(20);
  });

  it("flags a straight move that crosses the unreachable center", () => {
    const hit = firstUnreachable([
      { x: -140, y: 20, z: 0 },
      { x: 140, y: 20, z: 0 },
    ]);
    expect(hit).not.toBeNull();
    expect(Math.hypot(hit!.x, hit!.y)).toBeLessThan(123);
  });
});
