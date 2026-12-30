import type { BytePort } from "./bytes";

/** Confirmed in HUENIT arm firmware 2.1.0 strings: Nordic UART Service. */
export const NUS_SERVICE = "6e400001-b5a3-f393-e0a9-e50e24dcca9e";
export const NUS_RX = "6e400002-b5a3-f393-e0a9-e50e24dcca9e";
export const NUS_TX = "6e400003-b5a3-f393-e0a9-e50e24dcca9e";
export const BLE_NAME_PREFIX = "HUENIT";
const REMEMBER_KEY = "huenit-ble-device";

interface BleCharacteristic extends EventTarget {
  readonly uuid: string;
  readonly properties: {
    write?: boolean;
    writeWithoutResponse?: boolean;
    notify?: boolean;
    indicate?: boolean;
    read?: boolean;
  };
  writeValue(value: BufferSource): Promise<void>;
  writeValueWithoutResponse?(value: BufferSource): Promise<void>;
  startNotifications(): Promise<BleCharacteristic>;
  readValue?(): Promise<DataView>;
  readonly value?: DataView;
}

interface BleService {
  readonly uuid: string;
  getCharacteristic(uuid: string): Promise<BleCharacteristic>;
  getCharacteristics(): Promise<BleCharacteristic[]>;
}

interface BleServer {
  readonly connected: boolean;
  connect(): Promise<BleServer>;
  disconnect(): void;
  getPrimaryService(uuid: string): Promise<BleService>;
  getPrimaryServices(): Promise<BleService[]>;
}

interface BleDevice extends EventTarget {
  readonly id: string;
  readonly name?: string;
  readonly gatt?: BleServer;
}

interface Ble {
  requestDevice(options: {
    filters?: Array<{ namePrefix?: string; services?: string[] }>;
    optionalServices?: string[];
    acceptAllDevices?: boolean;
  }): Promise<BleDevice>;
  getDevices?(): Promise<BleDevice[]>;
}

declare global {
  interface Navigator {
    readonly bluetooth?: Ble;
  }
}

export interface BleScanRow {
  service: string;
  characteristic: string;
  properties: string;
}

export function bluetoothSupported(): boolean {
  return typeof navigator !== "undefined" && !!navigator.bluetooth;
}

export function rememberBleDevice(id: string, name: string): void {
  localStorage.setItem(REMEMBER_KEY, JSON.stringify({ id, name }));
}

export function rememberedBleDevice(): { id: string; name: string } | null {
  try {
    const raw = localStorage.getItem(REMEMBER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { id?: string; name?: string };
    if (!parsed.id) return null;
    return { id: parsed.id, name: parsed.name || "HUENIT" };
  } catch {
    return null;
  }
}

export async function previouslyGrantedBleDevices(): Promise<BleDevice[]> {
  if (!navigator.bluetooth?.getDevices) return [];
  return navigator.bluetooth.getDevices();
}

function propsOf(characteristic: BleCharacteristic): string {
  const flags = [];
  if (characteristic.properties.read) flags.push("read");
  if (characteristic.properties.write) flags.push("write");
  if (characteristic.properties.writeWithoutResponse) flags.push("writeWithoutResponse");
  if (characteristic.properties.notify) flags.push("notify");
  if (characteristic.properties.indicate) flags.push("indicate");
  return flags.join(", ") || "none";
}

export class BluetoothSerialPort implements BytePort {
  private onChunk: ((chunk: Uint8Array) => void) | null = null;
  private onClose: ((reason?: string) => void) | null = null;
  private writeChar: BleCharacteristic | null = null;
  private device: BleDevice | null = null;
  private closed = false;
  scan: BleScanRow[] = [];

  async connect(options: { acceptAll?: boolean; device?: BleDevice } = {}): Promise<string> {
    if (!navigator.bluetooth) throw new Error("Web Bluetooth is not available in this browser.");
    const device =
      options.device ??
      (await navigator.bluetooth.requestDevice(
        options.acceptAll
          ? { acceptAllDevices: true, optionalServices: [NUS_SERVICE] }
          : {
              filters: [{ namePrefix: BLE_NAME_PREFIX }, { namePrefix: "Huenit" }, { services: [NUS_SERVICE] }],
              optionalServices: [NUS_SERVICE],
            },
      ));
    if (!device.gatt) throw new Error("That Bluetooth device has no GATT server.");
    const server = await device.gatt.connect();
    this.scan = await scanServices(server);
    let service: BleService;
    try {
      service = await server.getPrimaryService(NUS_SERVICE);
    } catch {
      throw new Error(
        "Connected, but the Nordic UART service from firmware 2.1.0 was not found. Open the Bluetooth scanner and pick the write and notify characteristics.",
      );
    }
    this.writeChar = await service.getCharacteristic(NUS_RX);
    const notify = await service.getCharacteristic(NUS_TX);
    await notify.startNotifications();
    notify.addEventListener("characteristicvaluechanged", (event) => {
      const value = (event.target as BleCharacteristic).value;
      if (!value || !this.onChunk) return;
      this.onChunk(new Uint8Array(value.buffer, value.byteOffset, value.byteLength));
    });
    this.device = device;
    this.closed = false;
    rememberBleDevice(device.id, device.name || "HUENIT");
    device.addEventListener("gattserverdisconnected", () => {
      if (this.closed) return;
      this.closed = true;
      this.onClose?.("Bluetooth disconnected");
    });
    return device.name || "HUENIT Bluetooth";
  }

  async reconnectRemembered(): Promise<string | null> {
    const remembered = rememberedBleDevice();
    if (!remembered) return null;
    const devices = await previouslyGrantedBleDevices();
    const device = devices.find((item) => item.id === remembered.id);
    if (!device) return null;
    return this.connect({ device });
  }

  async start(onChunk: (chunk: Uint8Array) => void, onClose: (reason?: string) => void): Promise<void> {
    this.onChunk = onChunk;
    this.onClose = onClose;
  }

  async write(data: Uint8Array): Promise<void> {
    if (!this.writeChar) throw new Error("Bluetooth is not connected.");
    const chunkSize = 20;
    for (let offset = 0; offset < data.byteLength; offset += chunkSize) {
      const slice = data.subarray(offset, Math.min(data.byteLength, offset + chunkSize));
      const chunk = new Uint8Array(slice.byteLength);
      chunk.set(slice);
      if (this.writeChar.writeValueWithoutResponse) await this.writeChar.writeValueWithoutResponse(chunk);
      else await this.writeChar.writeValue(chunk);
    }
  }

  async close(): Promise<void> {
    this.closed = true;
    try {
      this.device?.gatt?.disconnect();
    } catch {
      // Already gone.
    }
    this.device = null;
    this.writeChar = null;
    this.onChunk = null;
  }
}

export async function scanBluetoothDevice(): Promise<{ name: string; rows: BleScanRow[] }> {
  if (!navigator.bluetooth) throw new Error("Web Bluetooth is not available in this browser.");
  const device = await navigator.bluetooth.requestDevice({
    acceptAllDevices: true,
    optionalServices: [NUS_SERVICE],
  });
  if (!device.gatt) throw new Error("That Bluetooth device has no GATT server.");
  const server = await device.gatt.connect();
  const rows = await scanServices(server);
  server.disconnect();
  return { name: device.name || device.id, rows };
}

async function scanServices(server: BleServer): Promise<BleScanRow[]> {
  const rows: BleScanRow[] = [];
  const services = await server.getPrimaryServices();
  for (const service of services) {
    const characteristics = await service.getCharacteristics();
    for (const characteristic of characteristics) {
      rows.push({
        service: service.uuid,
        characteristic: characteristic.uuid,
        properties: propsOf(characteristic),
      });
    }
  }
  return rows;
}
