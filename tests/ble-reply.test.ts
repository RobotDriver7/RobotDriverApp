import { describe, expect, it } from "vitest";
import { BluetoothSerialPort, NUS_RX, NUS_SERVICE, NUS_TX } from "../src/lib/bluetooth";
import { MockArmPort } from "../src/lib/mock-arm";
import { CMD_QUERY_POSE, noAckPaceMs } from "../src/lib/protocol";
import { GcodeSession } from "../src/lib/session";
import { GcodeStreamer } from "../src/lib/streamer";
import { parseGcode } from "../src/lib/gcode";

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
  notifyStarted = 0;
  listenerBeforeSubscribe = false;
  constructor(
    readonly uuid: string,
    readonly properties: { write?: boolean; writeWithoutResponse?: boolean; notify?: boolean },
    private readonly server: FakeServer,
  ) {
    super();
  }
  async writeValue(): Promise<void> {
    if (!this.server.connected) throw new Error("GATT Server is disconnected");
  }
  async writeValueWithoutResponse(): Promise<void> {
    if (!this.server.connected) throw new Error("GATT Server is disconnected");
  }
  async startNotifications(): Promise<FakeCharacteristic> {
    this.notifyStarted += 1;
    this.listenerBeforeSubscribe = true;
    this.emit("booted");
    return this;
  }
  emit(text: string): void {
    const bytes = new TextEncoder().encode(text);
    this.value = new DataView(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    this.dispatchEvent(new Event("characteristicvaluechanged"));
  }
}

class FakeServer {
  connected = false;
  rx = new FakeCharacteristic(NUS_RX, { write: true, writeWithoutResponse: true }, this);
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
  readonly id = "reply-arm";
  readonly name = "HUENIT_REPLY";
  constructor(readonly gatt: FakeServer) {
    super();
  }
}

class SilentPort {
  readonly writes: string[] = [];
  async start(): Promise<void> {}
  async write(data: Uint8Array): Promise<void> {
    this.writes.push(new TextDecoder().decode(data).trim());
  }
  async close(): Promise<void> {}
}

describe("pose commands", () => {
  it("reads XYZ with M1008 A3 and never treats M1008 A5 as a query", async () => {
    expect(CMD_QUERY_POSE).toBe("M1008 A3");
    const port = new MockArmPort();
    const session = new GcodeSession();
    await session.attach(port);
    await expect(session.command("M1008 A5", 1000)).rejects.toThrow(/M1008 A5/);
    expect(port.log).not.toContain("M1008 A5");
    const pose = await session.command("M1008 A3", 1000);
    expect(pose.lines.join(" ")).toMatch(/COORD/);
    await session.detach();
  });
});

describe("BLE replies", () => {
  it("subscribes after the notify listener and keeps a reply that arrives during subscribe", async () => {
    const server = new FakeServer();
    const device = new FakeDevice(server);
    const port = new BluetoothSerialPort({ settleMs: 0, postSubscribeMs: 0, commandGapMs: 0, backoffMs: [0, 0, 0] });
    const lines: string[] = [];
    await port.connect({ device });
    await port.start((chunk) => lines.push(new TextDecoder().decode(chunk)), () => undefined);
    expect(server.tx.notifyStarted).toBe(1);
    expect(lines.join("")).toContain("booted");
    server.tx.emit("COORD- X:1 Y:2 Z:3\r\n");
    expect(lines.join("")).toContain("COORD- X:1 Y:2 Z:3");
    await port.close();
  });

  it("accepts a reply with no trailing newline", async () => {
    const port = new SilentPort();
    const session = new GcodeSession();
    await session.attach(port);
    const pending = session.command("M115", 1000);
    await new Promise((resolve) => setTimeout(resolve, 10));
    (session as unknown as { ingestBytes(chunk: Uint8Array): void }).ingestBytes(new TextEncoder().encode("ok"));
    const result = await pending;
    expect(result.ok).toBe(true);
    await session.detach();
  });
});

describe("Bluetooth no-ack pacing", () => {
  it("paces a move from feedrate and distance", () => {
    const ms = noAckPaceMs("G1 X10 Y180 F600", { x: 0, y: 180, z: 0 }, 600);
    expect(ms).toBeGreaterThanOrEqual(1200);
  });

  it("switches back to acknowledged mode when a Bluetooth reply arrives", async () => {
    const port = new SilentPort();
    const session = new GcodeSession();
    await session.attach(port);
    session.setNoAck(true);
    (session as unknown as { ingestBytes(chunk: Uint8Array): void }).ingestBytes(new TextEncoder().encode("ok\n"));
    expect(session.repliesExpected).toBe(true);
    await session.detach();
  });

  it("streams without waiting for ok and does not send M400", async () => {
    const port = new SilentPort();
    const session = new GcodeSession();
    await session.attach(port);
    session.setNoAck(true);
    const streamer = new GcodeStreamer(session);
    const status = await streamer.run(parseGcode("G1 X1 Y180 F6000\n").commands, { waitForMotion: true });
    expect(status).toBe("done");
    expect(port.writes).toEqual(["G1 X1 Y180 F6000"]);
    await session.detach();
  });
});
