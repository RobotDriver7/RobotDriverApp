import { describe, expect, it } from "vitest";
import { homeCommands } from "../src/lib/protocol";
import { GcodeSession } from "../src/lib/session";
import { MockArmPort } from "../src/lib/mock-arm";
import {
  BURN_MOTION_COMMANDS,
  SMOOTH_JOG_MOTION_COMMANDS,
  actualSpeedMmS,
  combineJogSpecs,
  commandedFeed,
  isDiagonal,
  jogHoldAccel,
  jogHoldSegmentMm,
  jogHoldSpeedMmS,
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
    expect(lines[1]).toMatch(/^G1 X0\.707 Y180\.707 F\d+$/);
    expect(lines[1]).not.toMatch(/\bZ/);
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

  it("accelerates a long hold without changing the first segment", () => {
    expect(jogHoldAccel(0)).toBe(1);
    expect(jogHoldAccel(200)).toBe(1);
    expect(jogHoldAccel(1030)).toBeGreaterThan(1.3);
    expect(jogHoldAccel(4000)).toBe(1.75);
    expect(jogHoldSegmentMm("smooth", 1, 0)).toBe(4);
    expect(jogHoldSegmentMm("smooth", 1, 1780)).toBeGreaterThan(jogHoldSegmentMm("smooth", 1, 0));
    expect(jogHoldSpeedMmS("smooth", home, parseJogSpec("Y+"), 1780)).toBeGreaterThan(jogSpeedMmS("smooth", home, parseJogSpec("Y+")));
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
    expect(jogMoveCommand(home, parseJogSpec("X-"), 2, 90)).toBe("G1 X-2 F90");
  });

  it("sends a Z jog after Home as only a higher Z, with X and Y unchanged", () => {
    const afterHome = { x: 0, y: 180, z: 30 };
    const line = jogMoveCommand(afterHome, parseJogSpec("Z+"), 10, 90);
    expect(line).toBe("G1 Z40 F90");
    expect(line).not.toMatch(/\b[XY]/);
    expect(jogTapCommands(parseJogSpec("Z+"), 10, "smooth", afterHome)[1]).toMatch(/^G1 Z40 F\d+$/);
    expect(jogMoveCommand(afterHome, parseJogSpec("Z-"), 10, 90)).toBe("G1 Z20 F90");
  });

  it("after Home and M114, a 10 mm Z+ jog raises only Z", async () => {
    const port = new MockArmPort("stock", true);
    const session = new GcodeSession();
    await session.attach(port);
    let pose = { x: 0, y: 180, z: 0 };
    for (const line of ["G21", "G90", "M115", "M1008 A3"]) {
      const result = await session.command(line, 1000);
      if (result.pose) pose = result.pose;
    }
    for (const line of homeCommands(pose, true)) await session.command(line, 2000);
    const synced = await session.command("M114", 1000);
    expect(synced.pose).toBeTruthy();
    pose = synced.pose!;
    const move = jogMoveCommand(pose, parseJogSpec("Z+"), 10, 90);
    expect(move).toMatch(/^G1 Z-?\d+(\.\d+)? F90$/);
    expect(move).not.toMatch(/\b[XY]/);
    expect(Number(move.match(/Z(-?\d+(?:\.\d+)?)/)?.[1])).toBeGreaterThan(pose.z);
    await session.command("G90", 1000);
    await session.command(move, 1000);
    const after = await session.command("M114", 1000);
    expect(after.pose?.x).toBeCloseTo(pose.x, 2);
    expect(after.pose?.y).toBeCloseTo(pose.y, 2);
    expect(after.pose!.z).toBeGreaterThan(pose.z);
    expect(port.log.some((line) => line === move)).toBe(true);
    await session.detach();
  });

  it("does not treat a joint-angle reply as a confirmed XYZ pose", async () => {
    const port = new MockArmPort("stock", true);
    const poses: string[] = [];
    const session = new GcodeSession({ onPose: (pose) => poses.push(`${pose.x},${pose.y},${pose.z}`) });
    await session.attach(port);
    await session.command("M1008 A2", 1000);
    expect(poses).toEqual([]);
    const pose = await session.command("M114", 1000);
    expect(pose.pose).toBeTruthy();
    expect(poses.length).toBe(1);
    await session.detach();
  });
});
