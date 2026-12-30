import { describe, expect, it } from "vitest";
import { BluetoothSerialPort, NUS_RX, NUS_SERVICE, NUS_TX } from "../src/lib/bluetooth";
import { homeCommands } from "../src/lib/protocol";
import { jogMoveAllowed, jogTapCommands, nextJogPose, parseJogSpec } from "../src/lib/jog";
import { MotionDiscarded, MotionQueue, assertAbsoluteMotionLine, motionLineIsAbsolute } from "../src/lib/motion-queue";
import { GcodeSession } from "../src/lib/session";

class MemoryStorage {
  private readonly data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
}

if (typeof globalThis.localStorage === "undefined") {
  Object.defineProperty(globalThis, "localStorage", { value: new MemoryStorage() });
}

class FakeCharacteristic extends EventTarget {
  value: DataView | undefined;
  constructor(
    readonly uuid: string,
    readonly properties: { write?: boolean; writeWithoutResponse?: boolean; notify?: boolean },
    private readonly server: FakeServer,
  ) {
    super();
  }
  async writeValue(value: BufferSource): Promise<void> {
    const bytes = value instanceof Uint8Array ? value : new Uint8Array(value as ArrayBuffer);
    this.server.written.push(new TextDecoder().decode(bytes).trim());
    await new Promise((resolve) => setTimeout(resolve, 8));
  }
  async writeValueWithResponse(value: BufferSource): Promise<void> {
    await this.writeValue(value);
  }
  async startNotifications(): Promise<FakeCharacteristic> {
    return this;
  }
}

class FakeServer {
  connected = false;
  written: string[] = [];
  rx = new FakeCharacteristic(NUS_RX, { write: true, writeWithoutResponse: true, notify: false }, this);
  tx = new FakeCharacteristic(NUS_TX, { notify: true }, this);
  async connect(): Promise<FakeServer> {
    this.connected = true;
    return this;
  }
  disconnect(): void {
    this.connected = false;
  }
  async getPrimaryService(uuid: string) {
    if (uuid !== NUS_SERVICE) throw new Error("missing service");
    return {
      uuid,
      getCharacteristic: async (id: string) => {
        if (id === NUS_RX) return this.rx;
        if (id === NUS_TX) return this.tx;
        throw new Error(id);
      },
      getCharacteristics: async () => [this.rx, this.tx],
    };
  }
  async getPrimaryServices() {
    return [await this.getPrimaryService(NUS_SERVICE)];
  }
}

class FakeDevice extends EventTarget {
  id = "ble-noreply";
  name = "HUENIT_TEST";
  gatt = {
    connected: false,
    connect: async () => {
      this.gatt.connected = true;
      this.server.connected = true;
      return this.server;
    },
    disconnect: () => {
      this.gatt.connected = false;
      this.server.connected = false;
    },
    getPrimaryService: (uuid: string) => this.server.getPrimaryService(uuid),
    getPrimaryServices: () => this.server.getPrimaryServices(),
  };
  constructor(readonly server: FakeServer) {
    super();
  }
}

async function openSilentBle(): Promise<{ port: BluetoothSerialPort; session: GcodeSession; server: FakeServer }> {
  const server = new FakeServer();
  const device = new FakeDevice(server);
  const port = new BluetoothSerialPort({ settleMs: 0, postSubscribeMs: 0, commandGapMs: 0, backoffMs: [1], reconnectTries: 1 });
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { bluetooth: { requestDevice: async () => device } },
  });
  await port.connect();
  const session = new GcodeSession();
  await session.attach(port);
  session.setNoAck(true);
  server.written.length = 0;
  return { port, session, server };
}

function assertAbsoluteMotion(lines: readonly string[]): void {
  let absolute = true;
  for (const line of lines) {
    if (/^G90\b/i.test(line)) absolute = true;
    if (/^G91\b/i.test(line)) absolute = false;
    expect(line, line).not.toMatch(/^G91\b/i);
    expect(motionLineIsAbsolute(line, absolute), line).toBe(true);
    expect(line).not.toMatch(/^G1 Y-10\b/);
  }
}

describe("serialized absolute motion", () => {
  it("keeps rapid no-reply taps absolute and steps from the pose left by the previous tap", async () => {
    const { session, server } = await openSilentBle();
    const queue = new MotionQueue();
    let pose = { x: 0, y: 180, z: 30 };
    const tap = (spec: string) => queue.run(async (token) => {
      const vector = parseJogSpec(spec);
      expect(jogMoveAllowed(pose, vector, 10)).toBe(true);
      const lines = jogTapCommands(vector, 10, "smooth", pose, false);
      for (const line of lines) {
        if (!queue.alive(token)) throw new MotionDiscarded();
        await session.command(line, 1000, { paceNoAck: false });
      }
      pose = nextJogPose(pose, vector, 10);
    });

    await Promise.all([tap("Y-"), tap("Y-"), tap("Y-")]);
    const moves = server.written.filter((line) => /^G1\b/.test(line));
    expect(moves.map((line) => line.replace(/ F\d+$/, ""))).toEqual([
      "G1 X0 Y170 Z30",
      "G1 X0 Y160 Z30",
      "G1 X0 Y150 Z30",
    ]);
    expect(server.written.filter((line) => line === "G90")).toHaveLength(3);
    assertAbsoluteMotion(server.written);
    expect(pose).toEqual({ x: 0, y: 150, z: 30 });
    await session.detach();
  });

  it("homes during a jog without sending a relative line in absolute mode", async () => {
    const { session, server } = await openSilentBle();
    const queue = new MotionQueue();
    let pose = { x: 0, y: 180, z: 10 };
    const tap = queue.run(async (token) => {
      const vector = parseJogSpec("Y-");
      for (const line of jogTapCommands(vector, 10, "smooth", pose, false)) {
        if (!queue.alive(token)) throw new MotionDiscarded();
        await session.command(line, 1000, { paceNoAck: false });
      }
      pose = nextJogPose(pose, vector, 10);
    });
    await new Promise((resolve) => setTimeout(resolve, 4));
    queue.discard();
    session.dropQueued("Home");
    await tap.catch(() => undefined);
    await queue.run(async (token) => {
      for (const line of homeCommands(pose, false)) {
        if (!queue.alive(token)) throw new MotionDiscarded();
        await session.command(line, 1000, { paceNoAck: false });
      }
      pose = { x: 0, y: 180, z: Math.max(pose.z, 30) };
    });
    assertAbsoluteMotion(server.written);
    expect(server.written.some((line) => /^G1 Y-10\b/.test(line))).toBe(false);
    expect(server.written).toContain("G1 Z30 F150");
    expect(server.written).toContain("G1 X0 Y180 Z30 F150");
    expect(server.written.join("\n")).not.toMatch(/G91/);
    await session.detach();
  });

  it("drops queued taps on Stop and does not send them afterward", async () => {
    const queue = new MotionQueue();
    const sent: string[] = [];
    const slow = queue.run(async () => {
      sent.push("first");
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    const later = queue.run(async () => {
      sent.push("second");
    });
    await new Promise((resolve) => setTimeout(resolve, 5));
    queue.discard();
    await slow;
    await expect(later).rejects.toBeInstanceOf(MotionDiscarded);
    expect(sent).toEqual(["first"]);
  });

  it("waits for the discarded jog to finish before Home is sent", async () => {
    const { session, server } = await openSilentBle();
    const queue = new MotionQueue();
    let pose = { x: 0, y: 180, z: 30 };
    const tap = queue.run(async (token) => {
      for (const line of jogTapCommands(parseJogSpec("Y-"), 10, "smooth", pose, false)) {
        if (!queue.alive(token)) throw new MotionDiscarded();
        await session.command(line, 1000, { paceNoAck: false });
      }
      pose = nextJogPose(pose, parseJogSpec("Y-"), 10);
    });
    await new Promise((resolve) => setTimeout(resolve, 4));
    queue.discard();
    session.dropQueued("Home");
    await tap.catch(() => undefined);
    await queue.whenIdle();
    const beforeHome = server.written.length;
    await queue.run(async (token) => {
      for (const line of homeCommands(pose, false)) {
        if (!queue.alive(token)) throw new MotionDiscarded();
        assertAbsoluteMotionLine(line, true);
        await session.command(line, 1000, { paceNoAck: false });
      }
    });
    const homeLines = server.written.slice(beforeHome);
    expect(homeLines[0]).toBe("G90");
    expect(homeLines.some((line) => /^G1 X0 Y180 Z30\b/.test(line))).toBe(true);
    assertAbsoluteMotion(server.written);
    expect(server.written.join("\n")).not.toMatch(/G91|G1 Y-10\b/);
    await session.detach();
  });

  it("refuses a relative motion line even when the caller expected absolute mode", () => {
    expect(() => assertAbsoluteMotionLine("G91", true)).toThrow(/absolute/i);
    expect(() => assertAbsoluteMotionLine("G1 Y-10 F85", false)).toThrow(/absolute/i);
    expect(() => assertAbsoluteMotionLine("G1 X0 Y170 Z30 F85", true)).not.toThrow();
  });
});
