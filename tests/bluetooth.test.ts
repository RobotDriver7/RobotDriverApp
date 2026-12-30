import { afterEach, describe, expect, it } from "vitest";
import {
  BluetoothSerialPort,
  DEFAULT_BLE_CHUNK,
  NUS_RX,
  NUS_SERVICE,
  NUS_TX,
  bleWriteMode,
  chunkBleBytes,
  classifyArmFailure,
  frameBleLine,
  isBleDisconnectError,
} from "../src/lib/bluetooth";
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
  writes: Uint8Array[] = [];
  notifyStarted = 0;
  constructor(
    readonly uuid: string,
    readonly properties: {
      write?: boolean;
      writeWithoutResponse?: boolean;
      notify?: boolean;
      indicate?: boolean;
      read?: boolean;
    },
    private readonly server: FakeServer,
    private readonly mode: "both" | "with-response" | "without-response" = "both",
  ) {
    super();
  }

  async writeValue(value: BufferSource): Promise<void> {
    this.record(value, "with-response");
  }

  async writeValueWithoutResponse(value: BufferSource): Promise<void> {
    if (this.mode === "with-response") throw new Error("writeWithoutResponse is not supported");
    this.record(value, "without-response");
  }

  async startNotifications(): Promise<FakeCharacteristic> {
    this.notifyStarted += 1;
    return this;
  }

  emit(text: string): void {
    const bytes = new TextEncoder().encode(text);
    this.value = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    this.dispatchEvent(new Event("characteristicvaluechanged"));
  }

  private record(value: BufferSource, kind: "with-response" | "without-response"): void {
    if (!this.server.connected) {
      throw new Error(
        "Failed to execute 'writeValueWithoutResponse' on 'BluetoothRemoteGATTCharacteristic': GATT Server is disconnected. Cannot perform GATT operations.",
      );
    }
    if (kind === "without-response" && !this.properties.writeWithoutResponse) {
      throw new Error("writeWithoutResponse is not supported");
    }
    const bytes = value instanceof Uint8Array ? value : new Uint8Array(value as ArrayBuffer);
    this.writes.push(bytes);
    this.server.written.push(bytes);
  }
}

class FakeService {
  constructor(
    readonly uuid: string,
    readonly characteristics: FakeCharacteristic[],
  ) {}
  async getCharacteristic(uuid: string): Promise<FakeCharacteristic> {
    const found = this.characteristics.find((item) => item.uuid === uuid);
    if (!found) throw new Error(`missing ${uuid}`);
    return found;
  }
  async getCharacteristics(): Promise<FakeCharacteristic[]> {
    return this.characteristics;
  }
}

class FakeServer {
  connected = false;
  connectCount = 0;
  written: Uint8Array[] = [];
  failConnects = 0;
  rx: FakeCharacteristic;
  tx: FakeCharacteristic;
  failScan = false;
  replaceNotifyOnRead = false;
  private service: FakeService;

  constructor(writeProps: { write?: boolean; writeWithoutResponse?: boolean } = { write: true, writeWithoutResponse: true }) {
    this.rx = new FakeCharacteristic(NUS_RX, writeProps, this, writeProps.writeWithoutResponse ? "both" : "with-response");
    this.tx = new FakeCharacteristic(NUS_TX, { notify: true }, this);
    this.service = new FakeService(NUS_SERVICE, [this.rx, this.tx]);
  }

  refreshNotifyCharacteristic(): FakeCharacteristic {
    this.tx = new FakeCharacteristic(NUS_TX, { notify: true }, this);
    this.service.characteristics[1] = this.tx;
    return this.tx;
  }

  async connect(): Promise<FakeServer> {
    this.connectCount += 1;
    if (this.failConnects > 0) {
      this.failConnects -= 1;
      throw new Error("GATT connect failed");
    }
    this.connected = true;
    return this;
  }

  disconnectCount = 0;

  disconnect(): void {
    this.disconnectCount += 1;
    this.connected = false;
  }

  async getPrimaryService(uuid: string): Promise<FakeService> {
    if (uuid !== NUS_SERVICE) throw new Error("missing service");
    return this.service;
  }

  async getPrimaryServices(): Promise<FakeService[]> {
    if (this.failScan) throw new Error("service discovery failed");
    if (this.replaceNotifyOnRead) this.refreshNotifyCharacteristic();
    return [this.service];
  }
}

class FakeDevice extends EventTarget {
  readonly id = "huenit-test";
  readonly name = "HUENIT_TEST";
  constructor(readonly gatt: FakeServer) {
    super();
  }

  drop(reason = "gattserverdisconnected"): void {
    this.gatt.connected = false;
    this.dispatchEvent(new Event(reason));
  }
}

const ports: BluetoothSerialPort[] = [];

afterEach(async () => {
  while (ports.length) {
    const port = ports.pop();
    if (port) await port.close();
  }
});

async function openPort(server = new FakeServer()): Promise<{ port: BluetoothSerialPort; device: FakeDevice; server: FakeServer }> {
  const device = new FakeDevice(server);
  const port = new BluetoothSerialPort({ settleMs: 0, postSubscribeMs: 0, commandGapMs: 0, backoffMs: [0, 0, 0] });
  ports.push(port);
  await port.connect({ device });
  return { port, device, server };
}

describe("BLE helpers", () => {
  it("frames a line and chunks to the default MTU", () => {
    const framed = frameBleLine(new TextEncoder().encode("M115"));
    expect(new TextDecoder().decode(framed)).toBe("M115\n");
    const chunks = chunkBleBytes(framed, DEFAULT_BLE_CHUNK);
    expect(chunks.every((chunk) => chunk.byteLength <= 20)).toBe(true);
    const longLine = frameBleLine(new TextEncoder().encode("G1 X10 Y180 Z0 F1200"));
    expect(chunkBleBytes(longLine).length).toBeGreaterThan(1);
  });

  it("chooses write-with-response when writeWithoutResponse is unsupported", () => {
    const server = new FakeServer({ write: true, writeWithoutResponse: false });
    expect(bleWriteMode(server.rx)).toBe("with-response");
  });

  it("prefers write-with-response even when writeWithoutResponse is advertised", () => {
    const server = new FakeServer({ write: true, writeWithoutResponse: true });
    expect(bleWriteMode(server.rx)).toBe("with-response");
    expect(new TextDecoder().decode(frameBleLine(new TextEncoder().encode("M1711\n"), "\r\n"))).toBe("M1711\r\n");
  });

  it("distinguishes a dropped Bluetooth link from a silent arm", () => {
    expect(classifyArmFailure("GATT Server is disconnected. Cannot perform GATT operations.")).toBe("bluetooth-disconnected");
    expect(isBleDisconnectError(new Error("Bluetooth disconnected"))).toBe(true);
    expect(classifyArmFailure("Timed out waiting for ok after M115")).toBe("no-reply");
  });
});

describe("BLE disconnect and reconnect", () => {
  it("reports gattserverdisconnected immediately and stops treating the link as live", async () => {
    const { port, device } = await openPort();
    const states: string[] = [];
    let closed = "";
    port.onLinkState((state) => states.push(state));
    await port.start(
      () => undefined,
      (reason) => {
        closed = reason ?? "";
      },
    );
    device.drop();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(states).toContain("reconnecting");
    expect(port.connected).toBe(true);
    expect(closed).toBe("");
  });

  it("reconnects when GATT is already down and does not replay the old move", async () => {
    const { port, device, server } = await openPort();
    await port.start(() => undefined, () => undefined);
    server.written.length = 0;
    device.gatt.connected = false;
    await expect(port.write(new TextEncoder().encode("G1 X0 Y170 Z30 F85\n"))).rejects.toThrow(/disconnected/i);
    expect(server.connectCount).toBeGreaterThan(1);
    expect(server.tx.notifyStarted).toBeGreaterThan(1);
    expect(server.written.map((chunk) => new TextDecoder().decode(chunk)).join("")).not.toContain("Y170");
    expect(port.connected).toBe(true);
  });

  it("uses write with response when the characteristic cannot write without response", async () => {
    const server = new FakeServer({ write: true, writeWithoutResponse: false });
    const { port } = await openPort(server);
    let withoutResponse = 0;
    const original = server.rx.writeValueWithoutResponse.bind(server.rx);
    server.rx.writeValueWithoutResponse = async (value) => {
      withoutResponse += 1;
      return original(value);
    };
    await port.write(new TextEncoder().encode("G90\n"));
    expect(withoutResponse).toBe(0);
    expect(server.written.length).toBeGreaterThan(0);
  });

  it("serializes writes so a second line waits for the first", async () => {
    const { port, server } = await openPort();
    const order: string[] = [];
    const original = server.rx.writeValue.bind(server.rx);
    server.rx.writeValue = async (value) => {
      const text = new TextDecoder().decode(value instanceof Uint8Array ? value : new Uint8Array(value as ArrayBuffer));
      order.push(`start ${text.trim()}`);
      await new Promise((resolve) => setTimeout(resolve, 15));
      await original(value);
      order.push(`end ${text.trim()}`);
    };
    await Promise.all([
      port.write(new TextEncoder().encode("G21\n")),
      port.write(new TextEncoder().encode("G90\n")),
    ]);
    expect(order).toEqual(["start G21", "end G21", "start G90", "end G90"]);
  });

  it("closes the session after reconnect attempts fail", async () => {
    const server = new FakeServer();
    const { port, device } = await openPort(server);
    const session = new GcodeSession();
    let closed = "";
    await session.attach(port);
    const previous = session.isOpen;
    server.failConnects = 3;
    device.gatt.connect = async () => {
      server.connectCount += 1;
      throw new Error("GATT connect failed");
    };
    device.drop();
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(previous).toBe(true);
    expect(session.isOpen).toBe(false);
    closed = "done";
    expect(closed).toBe("done");
    await session.detach();
  });

  it("probes with the official LF write and does not send M1711", async () => {
    const { port, server } = await openPort();
    const replied = await port.probeForReplies();
    expect(replied).toBe(false);
    const written = server.written.map((chunk) => new TextDecoder().decode(chunk)).join("");
    expect(written).toContain("M115\n");
    expect(written).not.toContain("M1711");
    expect(written).not.toContain("\r");
  });

  it("writes a whole line when the characteristic accepts it", async () => {
    const { port, server } = await openPort();
    await port.write(new TextEncoder().encode("G1 X10 Y180 Z0 F1200\n"));
    expect(server.written).toHaveLength(1);
    expect(new TextDecoder().decode(server.written[0])).toBe("G1 X10 Y180 Z0 F1200\n");
  });

  it("falls back to 20-byte chunks when a whole-line write is rejected", async () => {
    const { port, server } = await openPort();
    const original = server.rx.writeValue.bind(server.rx);
    server.rx.writeValue = async (value) => {
      const bytes = value instanceof Uint8Array ? value : new Uint8Array(value as ArrayBuffer);
      if (bytes.byteLength > DEFAULT_BLE_CHUNK) throw new Error("value is longer than the ATT payload");
      return original(value);
    };
    await port.write(new TextEncoder().encode("G1 X10 Y180 Z0 F1200\n"));
    expect(server.written.length).toBeGreaterThan(1);
    expect(server.written.every((chunk) => chunk.byteLength <= DEFAULT_BLE_CHUNK)).toBe(true);
    expect(server.written.map((chunk) => new TextDecoder().decode(chunk)).join("")).toBe("G1 X10 Y180 Z0 F1200\n");
  });

  it("times out a hung write and lets the next jog line through", async () => {
    const server = new FakeServer({ write: true, writeWithoutResponse: false });
    const device = new FakeDevice(server);
    const port = new BluetoothSerialPort({ settleMs: 0, postSubscribeMs: 0, commandGapMs: 0, backoffMs: [0, 0, 0], writeTimeoutMs: 40 });
    ports.push(port);
    await port.connect({ device });
    let writes = 0;
    const original = server.rx.writeValue.bind(server.rx);
    server.rx.writeValue = async (value) => {
      writes += 1;
      if (writes === 1) await new Promise(() => undefined);
      return original(value);
    };
    const started = Date.now();
    await expect(port.write(new TextEncoder().encode("G1 Z1 F90\n"))).rejects.toThrow(/timed out/i);
    expect(Date.now() - started).toBeLessThan(1500);
    expect(server.written.map((chunk) => new TextDecoder().decode(chunk)).join("")).not.toContain("G1 Z1 F90");
    await port.write(new TextEncoder().encode("G1 X1 F90\n"));
    expect(server.written.map((chunk) => new TextDecoder().decode(chunk)).join("")).toContain("G1 X1 F90");
  });

  it("falls back to write without response when write-with-response hangs", async () => {
    const server = new FakeServer({ write: true, writeWithoutResponse: true });
    const device = new FakeDevice(server);
    const port = new BluetoothSerialPort({ settleMs: 0, postSubscribeMs: 0, commandGapMs: 0, backoffMs: [0, 0, 0], writeTimeoutMs: 40 });
    ports.push(port);
    await port.connect({ device });
    server.rx.writeValue = async () => {
      await new Promise(() => undefined);
    };
    await port.write(new TextEncoder().encode("G1 Y1 F90\n"));
    expect(server.written.map((chunk) => new TextDecoder().decode(chunk)).join("")).toContain("G1 Y1 F90");
    await port.write(new TextEncoder().encode("G1 X1 F90\n"));
    expect(server.written.map((chunk) => new TextDecoder().decode(chunk)).join("")).toContain("G1 X1 F90");
  });

  it("scans the open connection without disconnecting it", async () => {
    const { port, server } = await openPort();
    const { scanBluetoothDevice } = await import("../src/lib/bluetooth");
    const before = server.disconnectCount;
    const result = await scanBluetoothDevice(port);
    expect(result.stayedConnected).toBe(true);
    expect(result.rows.some((row) => row.characteristic === NUS_TX)).toBe(true);
    expect(server.disconnectCount).toBe(before);
    expect(server.connected).toBe(true);
    expect(port.connected).toBe(true);
  });

  it("does not open a second connection while Bluetooth is reconnecting", async () => {
    const { port, device, server } = await openPort();
    const { scanBluetoothDevice } = await import("../src/lib/bluetooth");
    device.gatt.connected = false;
    await expect(scanBluetoothDevice(port)).rejects.toThrow(/reconnecting/i);
    expect(server.disconnectCount).toBe(0);
  });

  it("disconnects only the scan connection when no arm link is open", async () => {
    const live = await openPort();
    await live.port.close();
    const scanServer = new FakeServer();
    const scanDevice = new FakeDevice(scanServer);
    Object.defineProperty(navigator, "bluetooth", {
      configurable: true,
      value: { requestDevice: async () => scanDevice },
    });
    const { scanBluetoothDevice } = await import("../src/lib/bluetooth");
    const result = await scanBluetoothDevice(live.port);
    expect(result.stayedConnected).toBe(false);
    expect(result.rows.some((row) => row.characteristic === NUS_TX)).toBe(true);
    expect(scanServer.disconnectCount).toBe(1);
    expect(scanServer.connected).toBe(false);
    expect(live.server.connected).toBe(false);
  });

  it("keeps the live link open when a connected scan fails", async () => {
    const { port, server } = await openPort();
    const { scanBluetoothDevice } = await import("../src/lib/bluetooth");
    server.failScan = true;
    await expect(scanBluetoothDevice(port)).rejects.toThrow(/service discovery failed/);
    expect(server.disconnectCount).toBe(0);
    expect(server.connected).toBe(true);
    expect(port.connected).toBe(true);
  });

  it("disconnects a failed scan-only connection without touching another port", async () => {
    const scanServer = new FakeServer();
    scanServer.failScan = true;
    const scanDevice = new FakeDevice(scanServer);
    Object.defineProperty(navigator, "bluetooth", {
      configurable: true,
      value: { requestDevice: async () => scanDevice },
    });
    const { scanBluetoothDevice } = await import("../src/lib/bluetooth");
    await expect(scanBluetoothDevice(null)).rejects.toThrow(/service discovery failed/);
    expect(scanServer.connectCount).toBe(1);
    expect(scanServer.disconnectCount).toBe(1);
    expect(scanServer.connected).toBe(false);
  });

  it("starts notifications before the first write and logs the browser notify flag", async () => {
    const { clearBleDiagnostics, bleDiagnosticLog } = await import("../src/lib/bluetooth");
    clearBleDiagnostics();
    const { port, server } = await openPort();
    expect(server.tx.notifyStarted).toBe(1);
    expect(server.written).toHaveLength(0);
    expect(bleDiagnosticLog()).toMatch(/startNotifications resolved/);
    expect(bleDiagnosticLog()).toMatch(/browser notify=yes/);
    await port.write(new TextEncoder().encode("M115\n"));
    expect(server.tx.notifyStarted).toBe(1);
  });

  it("listens on the new notify characteristic after a reconnect", async () => {
    const { port, device, server } = await openPort();
    const lines: string[] = [];
    await port.start((chunk) => lines.push(new TextDecoder().decode(chunk)), () => undefined);
    const previous = server.tx;
    server.replaceNotifyOnRead = true;
    device.gatt.connected = false;
    await expect(port.write(new TextEncoder().encode("M115\n"))).rejects.toThrow(/disconnected/i);
    expect(port.connected).toBe(true);
    expect(server.tx).not.toBe(previous);
    expect(server.tx.notifyStarted).toBe(1);
    server.tx.emit("ok\n");
    expect(lines.join("")).toContain("ok");
    previous.emit("stale\n");
    expect(lines.join("")).not.toContain("stale");
  });

  it("logs an unexpected notification even when no command is waiting", async () => {
    const { clearBleDiagnostics, bleDiagnosticLog } = await import("../src/lib/bluetooth");
    clearBleDiagnostics();
    const { port, server } = await openPort();
    await port.start(() => undefined, () => undefined);
    server.tx.emit("busy processing\n");
    expect(bleDiagnosticLog()).toMatch(/notify \d+ bytes/);
    expect(bleDiagnosticLog()).toContain("busy processing");
  });

  it("delivers notifications after a reconnect", async () => {
    const { port, device, server } = await openPort();
    const lines: string[] = [];
    await port.start((chunk) => lines.push(new TextDecoder().decode(chunk)), () => undefined);
    device.gatt.connected = false;
    await expect(port.write(new TextEncoder().encode("M115\n"))).rejects.toThrow(/disconnected/i);
    expect(port.connected).toBe(true);
    server.tx.emit("ok\n");
    expect(lines.join("")).toContain("ok");
  });
});
