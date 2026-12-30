import { describe, expect, it } from "vitest";
import {
  BURN_MOTION_COMMANDS,
  SMOOTH_JOG_MOTION_COMMANDS,
  actualSpeedMmS,
  combineJogSpecs,
  commandedFeed,
  isDiagonal,
  jogHoldSegmentMm,
  jogMotionCommands,
  jogMoveCommand,
  jogMoveAllowed,
  jogRefuseReason,
  jogReleaseCommands,
  jogSessionEndCommands,
  jogSessionStartCommands,
  jogTapCommands,
  jogSpeedMmS,
  lookaheadDepth,
  parseJogSpec,
  reachSpeedScale,
} from "../src/lib/jog";

const home = { x: 0, y: 180, z: 0 };

describe("jog command generation", () => {
  it("sends a diagonal as one G1 with a vector feed, not two axis moves", () => {
    const vector = parseJogSpec("X+Y+");
    expect(isDiagonal(vector)).toBe(true);
    const lines = jogTapCommands(vector, 1, "smooth", home);
    expect(lines[0]).toBe("G90");
    expect(lines[1]).toMatch(/^G1 X0\.707 Y180\.707 Z0 F\d+$/);
    expect(lines[1]).not.toMatch(/G0/);
    expect(lines).toContain("M400");
    expect(jogTapCommands(vector, 1, "smooth", home, false)).not.toContain("M400");
    expect(lines.join(" ")).not.toMatch(/G91|M204|M205/);
    expect(jogSessionStartCommands()).toEqual(["G90"]);
    expect(jogSessionEndCommands()).toEqual(["G90"]);
    const feed = Number(lines[1]!.match(/F(\d+)/)?.[1]);
    const straight = jogTapCommands(parseJogSpec("X+"), 1, "smooth", home)[1]!;
    expect(straight).toMatch(new RegExp(`F${feed}$`));
  });

  it("combines two held axis buttons into one diagonal", () => {
    expect(combineJogSpecs(["X+", "Y+"])).toEqual({ dx: 1, dy: 1, dz: 0 });
    expect(combineJogSpecs(["X+", "X-"])).toEqual({ dx: 0, dy: 0, dz: 0 });
  });

  it("uses a lower path speed in Smooth than in Normal", () => {
    const vector = parseJogSpec("Y+");
    expect(jogSpeedMmS("smooth", home, vector)).toBeLessThan(jogSpeedMmS("normal", home, vector));
    expect(commandedFeed(12)).toBe(90);
    expect(actualSpeedMmS(90)).toBeCloseTo(12, 5);
  });

  it("slows a diagonal near the outer reach", () => {
    const vector = parseJogSpec("X+Y+");
    const open = reachSpeedScale(home, vector);
    const edge = reachSpeedScale({ x: 0, y: 360, z: 0 }, vector);
    expect(edge).toBeLessThan(open);
  });

  it("holds with larger segments than a tiny tap step", () => {
    expect(jogHoldSegmentMm("smooth", 0.1)).toBe(4);
    expect(jogHoldSegmentMm("normal", 1)).toBe(6);
    expect(jogHoldSegmentMm("smooth", 10)).toBe(10);
  });

  it("stops a hold with the official quick-stop and restores absolute mode", () => {
    expect(jogReleaseCommands()).toEqual(["M4100"]);
    expect(jogReleaseCommands().join(" ")).not.toContain("M410 ");
    expect(jogReleaseCommands().join(" ")).not.toMatch(/M999|M17/);
  });

  it("names the height when a jog is refused", () => {
    expect(jogRefuseReason({ x: 0, y: 180, z: 40 })).toMatch(/At reach limit, move inward/);
    expect(jogRefuseReason({ x: 0, y: 180, z: 40 })).toMatch(/Z40/);
  });

  it("always allows a jog back toward the safe zone", () => {
    const outside = { x: 0, y: 400, z: 0 };
    expect(jogMoveAllowed(outside, parseJogSpec("Y-"), 10)).toBe(true);
    expect(jogMoveAllowed(outside, parseJogSpec("Y+"), 10)).toBe(false);
    expect(jogMoveAllowed(home, parseJogSpec("Y+"), 10)).toBe(true);
  });

  it("homes by raising Z, then moving XY with G1", async () => {
    const { homeCommands, HOME_SAFE_POSE } = await import("../src/lib/protocol");
    const { reachable } = await import("../src/lib/envelope");
    expect(reachable(HOME_SAFE_POSE.x, HOME_SAFE_POSE.y, HOME_SAFE_POSE.z)).toBe(true);
    const lines = homeCommands({ x: 10, y: 200, z: 4 }, true);
    expect(lines.join(" ")).toMatch(/G1 Z30/);
    expect(lines.join(" ")).toMatch(/G1 X0 Y180/);
    expect(lines.join(" ")).toMatch(/F150/);
    expect(lines.join(" ")).not.toMatch(/G0|G28|M1008 A5/);
    expect(homeCommands({ x: 0, y: 180, z: 40 }, false)).not.toContain("M400");
  });

  it("applies only firmware-confirmed jog accel commands", () => {
    expect(jogMotionCommands("smooth")).toEqual([...SMOOTH_JOG_MOTION_COMMANDS]);
    expect(jogMotionCommands("normal")).toEqual([...BURN_MOTION_COMMANDS]);
    expect(jogMotionCommands("smooth").join(" ")).not.toMatch(/M665|M410\b/);
  });

  it("keeps two segments queued on Bluetooth and three on USB", () => {
    expect(lookaheadDepth("ble")).toBe(2);
    expect(lookaheadDepth("usb")).toBe(3);
  });

  it("does not treat a straight move as a diagonal", () => {
    expect(jogMoveCommand(home, parseJogSpec("X-"), 2, 90)).toBe("G1 X-2 Y180 Z0 F90");
  });
});
