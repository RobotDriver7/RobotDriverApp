import { describe, expect, it } from "vitest";
import { classifyCameraPing, emptyAssembly, finishCameraImage, ingestCameraLine } from "../src/lib/camera-bridge";
import { MockArmPort } from "../src/lib/mock-arm";
import { GcodeSession } from "../src/lib/session";

describe("camera capture failure handling", () => {
  it("turns a missing bridge into a visible no-pong diagnosis", async () => {
    const port = new MockArmPort("missing");
    const session = new GcodeSession();
    await session.attach(port);
    const state = emptyAssembly();
    const stop = session.onLine((line) => ingestCameraLine(state, line));
    const result = await session.command("M118 P0 CAMPING 1", 3000);
    stop();
    const diagnosis = classifyCameraPing({
      timedOut: false,
      ack: result.ok,
      lines: result.lines,
      pong: state.pong,
    });
    expect(diagnosis.kind).toBe("no-pong");
    expect(diagnosis.message).toMatch(/CanMV starts RobotDriver from boot\.py/);
    expect(diagnosis.message).toMatch(/start it over USB/);
    await session.detach();
  });

  it("fails a snapshot with no header instead of returning an empty picture", () => {
    const state = emptyAssembly();
    ingestCameraLine(state, "CAMEND");
    expect(() => finishCameraImage(state)).toThrow(/header was lost/);
  });

  it("fails a snapshot when the camera reports CAMERR", () => {
    const state = emptyAssembly();
    ingestCameraLine(state, "CAMERR sensor");
    expect(() => finishCameraImage(state)).toThrow(/sensor/);
  });
});
