import type { BytePort } from "./bytes";

/** Nordic UART. HUENIT has not published its GATT UUIDs; this is an experimental guess. */
export const NUS_SERVICE = "6e400001-b5a3-f393-e0a9-e50e24dcca9e";
export const NUS_RX = "6e400002-b5a3-f393-e0a9-e50e24dcca9e";
export const NUS_TX = "6e400003-b5a3-f393-e0a9-e50e24dcca9e";

interface BluetoothRemoteGATTCharacteristic extends EventTarget {
  writeValue(value: BufferSource): Promise<void>;
  writeValueWithoutResponse?(value: BufferSource): Promise<void>;
  startNotifications(): Promise<BluetoothRemoteGATTCharacteristic>;
  readonly value?: DataView;
}

interface BluetoothRemoteGATTService {
  getCharacteristic(uuid: string): Promise<BluetoothRemoteGATTCharacteristic>;
  getCharacteristics(): Promise<BluetoothRemoteGATTCharacteristic[]>;
}

interface BluetoothRemoteGATTServer {
  connect(): Promise<BluetoothRemoteGATTServer>;
  disconnect(): void;
  getPrimaryService(uuid: string): Promise<BluetoothRemoteGATTService>;
  getPrimaryServices(): Promise<BluetoothRemoteGATTService[]>;
}

interface BluetoothDevice extends EventTarget {
  readonly name?: string;
  readonly gatt?: BluetoothRemoteGATTServer;
}

interface Bluetooth {
  requestDevice(options: {
    filters?: Array<{ namePrefix?: string; services?: string[] }>;
    optionalServices?: string[];
    acceptAllDevices?: boolean;
  }): Promise<BluetoothDevice>;
}

declare global {
  interface Navigator {
    readonly bluetooth?: Bluetooth;
  }
}

export function bluetoothSupported(): boolean {
  return typeof navigator !== "undefined" && !!navigator.bluetooth;
}

export class BluetoothSerialPort implements BytePort {
  private onChunk: ((chunk: Uint8Array) => void) | null = null;
  private rx: BluetoothRemoteGATTCharacteristic | null = null;
  private device: BluetoothDevice | null = null;

  async connect(): Promise<string> {
    if (!navigator.bluetooth) throw new Error("Web Bluetooth is not available in this browser.");
    const device = await navigator.bluetooth.requestDevice({
      filters: [{ namePrefix: "HUENIT" }, { namePrefix: "Huenit" }, { services: [NUS_SERVICE] }],
      optionalServices: [NUS_SERVICE],
    });
    if (!device.gatt) throw new Error("That Bluetooth device has no GATT server.");
    const server = await device.gatt.connect();
    let service: BluetoothRemoteGATTService;
    try {
      service = await server.getPrimaryService(NUS_SERVICE);
    } catch {
      throw new Error(
        "Connected over Bluetooth, but the Nordic UART service was not found. HUENIT has not published its Bluetooth protocol, so this experimental link cannot send G-code.",
      );
    }
    this.rx = await service.getCharacteristic(NUS_RX);
    const tx = await service.getCharacteristic(NUS_TX);
    await tx.startNotifications();
    tx.addEventListener("characteristicvaluechanged", (event) => {
      const value = (event.target as BluetoothRemoteGATTCharacteristic).value;
      if (!value || !this.onChunk) return;
      this.onChunk(new Uint8Array(value.buffer, value.byteOffset, value.byteLength));
    });
    this.device = device;
    device.addEventListener("gattserverdisconnected", () => {
      this.onChunk = null;
    });
    return device.name || "HUENIT Bluetooth";
  }

  async start(onChunk: (chunk: Uint8Array) => void): Promise<void> {
    this.onChunk = onChunk;
  }

  async write(data: Uint8Array): Promise<void> {
    if (!this.rx) throw new Error("Bluetooth is not connected.");
    const chunk = new Uint8Array(data.byteLength);
    chunk.set(data);
    if (this.rx.writeValueWithoutResponse) await this.rx.writeValueWithoutResponse(chunk);
    else await this.rx.writeValue(chunk);
  }

  async close(): Promise<void> {
    this.device?.gatt?.disconnect();
    this.device = null;
    this.rx = null;
    this.onChunk = null;
  }
}
