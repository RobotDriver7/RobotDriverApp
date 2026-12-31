import { afterEach, describe, expect, it } from "vitest";
import {
  BluetoothSerialPort,
  NUS_RX,
  NUS_SERVICE,
  NUS_TX,
  bluetoothPermissionReport,
  explainBleError,
  huenitBleRequestOptions,
  rememberBleDevice,
} from "../src/lib/bluetooth";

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
  clear(): void {
    this.data.clear();
  }
}

const storage = new MemoryStorage();
Object.defineProperty(globalThis, "localStorage", { configurable: true, value: storage });

class FakeCharacteristic extends EventTarget {
  value: DataView | undefined;
  constructor(
    readonly uuid: string,
    readonly properties: { write?: boolean; writeWithoutResponse?: boolean; notify?: boolean },
  ) {
    super();
  }
  async writeValue(): Promise<void> {}
  async writeValueWithoutResponse(): Promise<void> {}
  async startNotifications(): Promise<FakeCharacteristic> {
    return this;
  }
}

class FakeServer {
  connected = false;
  connectCount = 0;
  failConnects = 0;
  private readonly rx = new FakeCharacteristic(NUS_RX, { write: true, writeWithoutResponse: true });
  private readonly tx = new FakeCharacteristic(NUS_TX, { notify: true });
  async connect(): Promise<FakeServer> {
    this.connectCount += 1;
    if (this.failConnects > 0) {
      this.failConnects -= 1;
      throw new Error("GATT connect failed");
    }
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
      getCharacteristic: async (id: string) => (id === NUS_RX ? this.rx : this.tx),
      getCharacteristics: async () => [this.rx, this.tx],
    };
  }
  async getPrimaryServices() {
    return [
      {
        uuid: NUS_SERVICE,
        getCharacteristic: async (id: string) => (id === NUS_RX ? this.rx : this.tx),
        getCharacteristics: async () => [this.rx, this.tx],
      },
    ];
  }
}

class FakeDevice extends EventTarget {
  watchCount = 0;
  constructor(
    readonly id: string,
    readonly name: string,
    readonly gatt: FakeServer,
    private readonly advertise = false,
  ) {
    super();
  }
  async watchAdvertisements(options?: { signal?: AbortSignal }): Promise<void> {
    this.watchCount += 1;
    if (!this.advertise) {
      await new Promise<void>((_, reject) => {
        options?.signal?.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
      });
      return;
    }
    queueMicrotask(() => this.dispatchEvent(new Event("advertisementreceived")));
  }
}

const ports: BluetoothSerialPort[] = [];

afterEach(async () => {
  while (ports.length) {
    const port = ports.pop();
    if (port) await port.close();
  }
  storage.clear();
  Object.defineProperty(navigator, "bluetooth", { configurable: true, value: undefined });
  Object.defineProperty(navigator, "userActivation", { configurable: true, value: undefined });
});

function port(): BluetoothSerialPort {
  const next = new BluetoothSerialPort({ settleMs: 0, postSubscribeMs: 0, commandGapMs: 0, backoffMs: [0, 0, 0] });
  ports.push(next);
  return next;
}

describe("Bluetooth permission reconnect", () => {
  it("asks for HUENIT name prefixes and the Nordic UART service", () => {
    const options = huenitBleRequestOptions();
    expect(options.filters).toEqual([
      { namePrefix: "HUENIT" },
      { namePrefix: "Huenit" },
      { services: [NUS_SERVICE] },
    ]);
    expect(options.optionalServices).toEqual([NUS_SERVICE]);
  });

  it("reconnects a remembered granted device without opening the chooser", async () => {
    const device = new FakeDevice("arm-1", "HUENIT_94E1", new FakeServer());
    let chooserCalls = 0;
    rememberBleDevice(device.id, device.name);
    Object.defineProperty(navigator, "bluetooth", {
      configurable: true,
      value: {
        getAvailability: async () => true,
        getDevices: async () => [device],
        requestDevice: async () => {
          chooserCalls += 1;
          return device;
        },
      },
    });
    const name = await port().reconnectRemembered(20);
    expect(name).toBe("HUENIT_94E1");
    expect(chooserCalls).toBe(0);
    expect(device.gatt.connected).toBe(true);
  });

  it("does not call requestDevice when getDevices is missing", async () => {
    let chooserCalls = 0;
    rememberBleDevice("arm-1", "HUENIT_94E1");
    Object.defineProperty(navigator, "bluetooth", {
      configurable: true,
      value: {
        requestDevice: async () => {
          chooserCalls += 1;
          throw new Error("chooser should stay closed");
        },
      },
    });
    await expect(port().reconnectRemembered(20)).resolves.toBeNull();
    expect(chooserCalls).toBe(0);
  });

  it("waits for an advertisement when the granted arm is asleep", async () => {
    const server = new FakeServer();
    server.failConnects = 1;
    const device = new FakeDevice("arm-1", "HUENIT_94E1", server, true);
    rememberBleDevice(device.id, device.name);
    Object.defineProperty(navigator, "bluetooth", {
      configurable: true,
      value: {
        getDevices: async () => [device],
        requestDevice: async () => {
          throw new Error("chooser should stay closed");
        },
      },
    });
    const name = await port().reconnectRemembered(200);
    expect(name).toBe("HUENIT_94E1");
    expect(device.watchCount).toBe(1);
    expect(server.connectCount).toBe(2);
  });

  it("refuses the chooser when there is no user gesture", async () => {
    let chooserCalls = 0;
    Object.defineProperty(navigator, "userActivation", { configurable: true, value: { isActive: false } });
    Object.defineProperty(navigator, "bluetooth", {
      configurable: true,
      value: {
        requestDevice: async () => {
          chooserCalls += 1;
          throw new Error("chooser should stay closed");
        },
      },
    });
    await expect(port().connect()).rejects.toMatchObject({ name: "SecurityError" });
    expect(chooserCalls).toBe(0);
  });

  it("maps chooser, permission, adapter, and advertising failures to plain guidance", () => {
    expect(explainBleError(new DOMException("User cancelled the requestDevice() chooser.", "NotFoundError"), "HUENIT_94E1")).toBe(
      "No arm picked, tap Allow Bluetooth and choose HUENIT_94E1.",
    );
    expect(explainBleError(new DOMException("Must be handling a user gesture to show a permission request.", "SecurityError"))).toMatch(
      /Nearby devices/,
    );
    expect(explainBleError(new DOMException("Bluetooth permission denied", "NotAllowedError"))).toMatch(/lock icon/);
    expect(explainBleError(new Error("Bluetooth is off. Turn Bluetooth on, then tap Allow Bluetooth."))).toMatch(/Bluetooth is off/);
    expect(explainBleError(new Error("GATT connect failed"))).toMatch(/blinks blue/);
    expect(explainBleError(new Error("Another app is holding the connection"))).toMatch(/Close the HUENIT app/);
  });

  it("reports availability, getDevices support, and the remembered arm", async () => {
    rememberBleDevice("arm-1", "HUENIT_94E1");
    const device = new FakeDevice("arm-1", "HUENIT_94E1", new FakeServer());
    Object.defineProperty(navigator, "bluetooth", {
      configurable: true,
      value: {
        getAvailability: async () => true,
        getDevices: async () => [device],
        requestDevice: async () => device,
      },
    });
    const report = await bluetoothPermissionReport();
    expect(report).toMatch(/Bluetooth adapter: available/);
    expect(report).toMatch(/getDevices: supported/);
    expect(report).toMatch(/Remembered arm: HUENIT_94E1 \(arm-1\)/);
    expect(report).toMatch(/Granted device: HUENIT_94E1/);
    expect(report).toMatch(/enable-web-bluetooth-new-permissions-backend/);
    expect(report).toMatch(/does not keep Bluetooth permission/);
  });
});
