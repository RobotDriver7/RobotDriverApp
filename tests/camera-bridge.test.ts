import { describe, expect, it } from "vitest";
import {
  cameraImageLines,
  emptyAssembly,
  finishCameraImage,
  ingestCameraLine,
} from "../src/lib/camera-bridge";
import { MockArmPort } from "../src/lib/mock-arm";
import { mockCameraJpeg } from "../src/lib/mock-jpeg";
import { GcodeSession } from "../src/lib/session";

describe("camera bridge", () => {
  it("reassembles a chunked snapshot and checks the sum", () => {
    const jpeg = mockCameraJpeg();
    const state = emptyAssembly();
    for (const line of cameraImageLines(jpeg)) ingestCameraLine(state, line);
    const decoded = finishCameraImage(state);
    expect(Array.from(decoded)).toEqual(Array.from(jpeg));
  });

  it("pings and snaps through the mock arm link", async () => {
    const port = new MockArmPort();
    const session = new GcodeSession();
    await session.attach(port);
    const state = emptyAssembly();
    const stop = session.onLine((line) => ingestCameraLine(state, line));
    await session.command("M118 P0 CAMPING 1", 3000);
    expect(state.pong).toBe("1");
    const done = new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("no CAMEND")), 3000);
      const check = () => {
        if (state.done) {
          clearTimeout(timer);
          resolve();
        } else setTimeout(check, 10);
      };
      check();
    });
    await session.command("M118 P0 CAMSNAP 35 half", 3000);
    await done;
    stop();
    const frame = finishCameraImage(state);
    expect(frame[0]).toBe(0xff);
    expect(frame[1]).toBe(0xd8);
    await session.detach();
  });
});
