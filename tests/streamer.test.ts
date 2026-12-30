import { describe, expect, it } from "vitest";
import { parseGcode } from "../src/lib/gcode";
import { MockArmPort } from "../src/lib/mock-arm";
import { GcodeSession } from "../src/lib/session";
import { GcodeStreamer } from "../src/lib/streamer";

describe("ack streaming", () => {
  it("sends the next line only after ok, and waits for motion", async () => {
    const port = new MockArmPort();
    const session = new GcodeSession();
    await session.attach(port);
    const streamer = new GcodeStreamer(session);
    const parsed = parseGcode("G21\nG1 X10 Y180 F1200\n");
    const status = await streamer.run(parsed.commands, { waitForMotion: true });
    expect(status).toBe("done");
    expect(port.log).toEqual(["G21", "G1 X10 Y180 F1200", "M400"]);
    await session.detach();
  });

  it("always blocks G28", async () => {
    const port = new MockArmPort();
    const session = new GcodeSession();
    await session.attach(port);
    const streamer = new GcodeStreamer(session);
    await expect(streamer.run(parseGcode("G28\n").commands, { allowG28: true })).rejects.toThrow(/G28/);
    await expect(session.command("G28", 1000)).rejects.toThrow(/G28/);
    await session.detach();
  });
});
