import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import type { BleCharacteristic, BleDevice, BleServer, BleService } from "./bluetooth";
import type { FtdiUsbDevice } from "./ftdi";

interface NativeDevice {
  id: string;
  name: string;
}

interface NativeUsbRow {
  id: string;
  vendorId: number;
  productId: number;
  serialNumber: string;
  manufacturerName?: string;
  productName?: string;
  permitted?: boolean;
}

interface NativeEndpoint {
  endpointNumber: number;
  direction: "in" | "out";
  type: string;
}

interface RobotDriverLinkPlugin {
  bleAvailable(): Promise<{ available: boolean }>;
  blePick(options: { acceptAll?: boolean }): Promise<NativeDevice>;
  bleRemembered(): Promise<{ devices: NativeDevice[] }>;
  bleConnect(options: { id: string }): Promise<void>;
  bleDisconnect(options: { id: string }): Promise<void>;
  bleServices(options: { id: string }): Promise<{
    services: Array<{
      uuid: string;
      characteristics: Array<{
        uuid: string;
        read: boolean;
        write: boolean;
        writeWithoutResponse: boolean;
        notify: boolean;
        indicate: boolean;
      }>;
    }>;
  }>;
  bleWrite(options: { id: string; value: string; withResponse: boolean }): Promise<void>;
  bleSubscribe(options: { id: string; characteristic: string }): Promise<void>;
  usbList(): Promise<{ devices: NativeUsbRow[] }>;
  usbListAll(): Promise<{ devices: NativeUsbRow[] }>;
  usbRequest(options: { vendorId?: number; productId?: number; acceptAll?: boolean }): Promise<NativeUsbRow>;
  usbOpen(options: { id: string }): Promise<{
    interfaces: Array<{
      interfaceNumber: number;
      endpoints: NativeEndpoint[];
    }>;
  }>;
  usbClose(options: { id: string }): Promise<void>;
  usbClaim(options: { id: string; interfaceNumber: number }): Promise<void>;
  usbRelease(options: { id: string; interfaceNumber: number }): Promise<void>;
  usbControlOut(options: { id: string; requestType?: number; request: number; value: number; index: number; data?: string }): Promise<void>;
  uiReady(): Promise<void>;
  setAllowLandscape(options: { allow: boolean }): Promise<void>;
  usbBulkOut(options: { id: string; endpoint: number; data: string }): Promise<void>;
  usbBulkIn(options: { id: string; endpoint: number; length: number; timeoutMs: number }): Promise<{ data: string }>;
  addListener(event: "bleNotify", listener: (event: { id: string; characteristic: string; value: string }) => void): Promise<PluginListenerHandle>;
  addListener(event: "bleDisconnected", listener: (event: { id: string }) => void): Promise<PluginListenerHandle>;
  addListener(event: "usbAttached", listener: (event: NativeUsbRow) => void): Promise<PluginListenerHandle>;
  usbPermit(options: { id: string }): Promise<NativeUsbRow>;
  requestCameraPermission(): Promise<{ granted: boolean }>;
  setKeepScreenOn(options: { on: boolean }): Promise<void>;
  saveSharedText(options: { name: string; text: string }): Promise<void>;
  readSharedText(options: { name: string }): Promise<{ text: string }>;
  saveDiagReport(options: { name: string; text: string }): Promise<void>;
  listDiagReports(): Promise<{ names: string[] }>;
  readDiagReport(options: { name: string }): Promise<{ text: string }>;
  deleteDiagReport(options: { name: string }): Promise<void>;
}

const Link = registerPlugin<RobotDriverLinkPlugin>("RobotDriverLink");

export function nativeLinkActive(): boolean {
  return Capacitor.isNativePlatform();
}

/** Connected USB devices, including ones the app has not opened yet. */
export async function listNativeUsb(): Promise<NativeUsbRow[]> {
  if (!nativeLinkActive()) return [];
  try {
    const listed = await Link.usbListAll();
    return Array.isArray(listed?.devices) ? listed.devices : [];
  } catch (error) {
    throw error instanceof Error ? error : new Error("USB info could not be read.");
  }
}

/** Ask for USB permission so the serial, manufacturer, and product can be read. */
export async function requestNativeUsbAccess(): Promise<void> {
  if (!nativeLinkActive()) return;
  await Link.usbRequest({ acceptAll: true });
}

export async function requestTeachCameraPermission(): Promise<void> {
  if (!nativeLinkActive()) return;
  const result = await Link.requestCameraPermission();
  if (!result.granted) throw new Error("Allow the phone camera so Teach can capture examples.");
}

export async function saveSharedBackup(name: string, text: string): Promise<void> {
  if (!nativeLinkActive()) return;
  await Link.saveSharedText({ name, text });
}

export async function savePublicDiagReport(name: string, text: string): Promise<void> {
  if (!nativeLinkActive()) return;
  await Link.saveDiagReport({ name, text });
}

export async function listPublicDiagReports(): Promise<string[]> {
  if (!nativeLinkActive()) return [];
  try {
    const result = await Link.listDiagReports();
    return Array.isArray(result?.names) ? result.names : [];
  } catch {
    return [];
  }
}

export async function readPublicDiagReport(name: string): Promise<string> {
  if (!nativeLinkActive()) return "";
  try {
    const result = await Link.readDiagReport({ name });
    return result?.text || "";
  } catch {
    return "";
  }
}

export async function deletePublicDiagReport(name: string): Promise<void> {
  if (!nativeLinkActive()) return;
  await Link.deleteDiagReport({ name });
}

export async function readSharedBackup(name: string): Promise<string> {
  if (!nativeLinkActive()) return "";
  try {
    const result = await Link.readSharedText({ name });
    return result?.text || "";
  } catch {
    return "";
  }
}

export async function markNativeUiReady(): Promise<void> {
  if (!nativeLinkActive()) return;
  try {
    await Link.uiReady();
  } catch {
    // Older shells ignore the splash handoff.
  }
}

/** Portrait stays locked until Help turns landscape on. Older shells ignore this. */
export async function setNativeAllowLandscape(allow: boolean): Promise<void> {
  if (!nativeLinkActive()) return;
  try {
    await Link.setAllowLandscape({ allow });
  } catch {
    // Older shells stay on the manifest portrait lock.
  }
}

function bytesOf(value: BufferSource): Uint8Array {
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(text: string): Uint8Array {
  const binary = atob(text || "");
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

class NativeCharacteristic extends EventTarget implements BleCharacteristic {
  value?: DataView;
  readonly properties: BleCharacteristic["properties"];

  constructor(
    private readonly deviceId: string,
    readonly uuid: string,
    properties: BleCharacteristic["properties"],
  ) {
    super();
    this.properties = properties;
  }

  async writeValue(value: BufferSource): Promise<void> {
    await this.writeValueWithResponse(value);
  }

  async writeValueWithResponse(value: BufferSource): Promise<void> {
    await Link.bleWrite({ id: this.deviceId, value: toBase64(bytesOf(value)), withResponse: true });
  }

  async writeValueWithoutResponse(value: BufferSource): Promise<void> {
    await Link.bleWrite({ id: this.deviceId, value: toBase64(bytesOf(value)), withResponse: false });
  }

  async startNotifications(): Promise<BleCharacteristic> {
    await Link.bleSubscribe({ id: this.deviceId, characteristic: this.uuid });
    return this;
  }

  receive(bytes: Uint8Array): void {
    this.value = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    this.dispatchEvent(new Event("characteristicvaluechanged"));
  }
}

class NativeService implements BleService {
  constructor(
    readonly uuid: string,
    private readonly characteristics: NativeCharacteristic[],
  ) {}

  async getCharacteristic(uuid: string): Promise<BleCharacteristic> {
    const found = this.characteristics.find((item) => item.uuid.toLowerCase() === uuid.toLowerCase());
    if (!found) throw new Error(`Bluetooth characteristic ${uuid} was not found.`);
    return found;
  }

  async getCharacteristics(): Promise<BleCharacteristic[]> {
    return this.characteristics;
  }
}

class NativeServer implements BleServer {
  connected = false;
  private services: NativeService[] = [];

  constructor(private readonly device: NativeBleDevice) {}

  async connect(): Promise<BleServer> {
    await Link.bleConnect({ id: this.device.id });
    this.connected = true;
    this.services = [];
    return this;
  }

  disconnect(): void {
    this.connected = false;
    void Link.bleDisconnect({ id: this.device.id });
    this.device.dispatchEvent(new Event("gattserverdisconnected"));
  }

  async getPrimaryService(uuid: string): Promise<BleService> {
    const services = await this.getPrimaryServices();
    const found = services.find((item) => item.uuid.toLowerCase() === uuid.toLowerCase());
    if (!found) throw new Error(`Bluetooth service ${uuid} was not found.`);
    return found;
  }

  async getPrimaryServices(): Promise<BleService[]> {
    if (!this.connected) throw new Error("Bluetooth is not connected.");
    if (this.services.length) return this.services;
    const listed = await Link.bleServices({ id: this.device.id });
    this.services = listed.services.map((service) => new NativeService(
      service.uuid,
      service.characteristics.map((characteristic) => {
        const item = new NativeCharacteristic(this.device.id, characteristic.uuid, {
          read: characteristic.read,
          write: characteristic.write,
          writeWithoutResponse: characteristic.writeWithoutResponse,
          notify: characteristic.notify,
          indicate: characteristic.indicate,
        });
        this.device.rememberCharacteristic(item);
        return item;
      }),
    ));
    return this.services;
  }

  markDisconnected(): void {
    this.connected = false;
    this.services = [];
  }
}

class NativeBleDevice extends EventTarget implements BleDevice {
  readonly gatt: NativeServer;
  private readonly characteristics = new Map<string, NativeCharacteristic>();

  constructor(readonly id: string, readonly name: string) {
    super();
    this.gatt = new NativeServer(this);
  }

  rememberCharacteristic(characteristic: NativeCharacteristic): void {
    this.characteristics.set(characteristic.uuid.toLowerCase(), characteristic);
  }

  notify(characteristic: string, value: string): void {
    this.characteristics.get(characteristic.toLowerCase())?.receive(fromBase64(value));
  }

  dropped(): void {
    this.gatt.markDisconnected();
    this.dispatchEvent(new Event("gattserverdisconnected"));
  }
}

class NativeUsbDevice implements FtdiUsbDevice {
  opened = false;
  configuration: FtdiUsbDevice["configuration"] = null;

  constructor(
    readonly id: string,
    readonly vendorId: number,
    readonly productId: number,
    readonly serialNumber: string,
    readonly productName: string,
  ) {}

  async open(): Promise<void> {
    const opened = await Link.usbOpen({ id: this.id });
    this.opened = true;
    this.configuration = {
      interfaces: opened.interfaces.map((iface) => ({
        interfaceNumber: iface.interfaceNumber,
        alternates: [{ endpoints: iface.endpoints }],
      })),
    };
  }

  async close(): Promise<void> {
    this.opened = false;
    await Link.usbClose({ id: this.id });
  }

  async selectConfiguration(): Promise<void> {
    if (!this.opened) await this.open();
  }

  async claimInterface(interfaceNumber: number): Promise<void> {
    await Link.usbClaim({ id: this.id, interfaceNumber });
  }

  async releaseInterface(interfaceNumber: number): Promise<void> {
    await Link.usbRelease({ id: this.id, interfaceNumber });
  }

  async controlTransferOut(setup: { requestType?: string; recipient?: string; request: number; value: number; index: number }, data?: BufferSource): Promise<{ status: string }> {
    const vendor = setup.requestType !== "class";
    const iface = setup.recipient === "interface";
    const requestType = (vendor ? 0x40 : 0x20) | (iface ? 0x01 : 0x00);
    await Link.usbControlOut({
      id: this.id,
      requestType,
      request: setup.request,
      value: setup.value,
      index: setup.index,
      data: data ? toBase64(bytesOf(data)) : undefined,
    });
    return { status: "ok" };
  }

  async transferIn(endpointNumber: number, length: number): Promise<{ data?: DataView; status: string }> {
    const result = await Link.usbBulkIn({ id: this.id, endpoint: endpointNumber, length, timeoutMs: 40 });
    if (!result.data) return { status: "ok" };
    const bytes = fromBase64(result.data);
    return { status: "ok", data: new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength) };
  }

  async transferOut(endpointNumber: number, data: BufferSource): Promise<{ status: string }> {
    await Link.usbBulkOut({ id: this.id, endpoint: endpointNumber, data: toBase64(bytesOf(data)) });
    return { status: "ok" };
  }
}

const bleDevices = new Map<string, NativeBleDevice>();
const usbDevices = new Map<string, NativeUsbDevice>();

function bleDevice(row: NativeDevice): NativeBleDevice {
  const existing = bleDevices.get(row.id);
  if (existing) return existing;
  const created = new NativeBleDevice(row.id, row.name || "HUENIT");
  bleDevices.set(row.id, created);
  return created;
}

function usbDevice(row: NativeUsbRow): NativeUsbDevice {
  const existing = usbDevices.get(row.id);
  if (existing) return existing;
  const created = new NativeUsbDevice(row.id, row.vendorId, row.productId, row.serialNumber || "", row.productName || "");
  usbDevices.set(row.id, created);
  return created;
}

export function installNativeLink(): void {
  if (!nativeLinkActive() || typeof navigator === "undefined") return;
  const bluetooth = {
    async requestDevice(options: { acceptAllDevices?: boolean }): Promise<BleDevice> {
      const picked = await Link.blePick({ acceptAll: options.acceptAllDevices === true });
      return bleDevice(picked);
    },
    async getDevices(): Promise<BleDevice[]> {
      const remembered = await Link.bleRemembered();
      return remembered.devices.map((row) => bleDevice(row));
    },
    async getAvailability(): Promise<boolean> {
      const state = await Link.bleAvailable();
      return state.available;
    },
  };
  Object.defineProperty(navigator, "robotDriverNative", { configurable: true, value: true });
  Object.defineProperty(navigator, "bluetooth", { configurable: true, value: bluetooth });
  const usb = {
    async requestDevice(options: { filters?: Array<{ vendorId: number; productId?: number }>; acceptAllDevices?: boolean }): Promise<FtdiUsbDevice> {
      const filter = options.filters?.[0];
      const picked = await Link.usbRequest({
        vendorId: filter?.vendorId,
        productId: filter?.productId,
        acceptAll: options.acceptAllDevices === true || !filter,
      });
      return usbDevice(picked);
    },
    async getDevices(): Promise<FtdiUsbDevice[]> {
      const listed = await Link.usbList();
      return listed.devices.map((row) => usbDevice(row));
    },
  };
  Object.defineProperty(navigator, "usb", { configurable: true, value: usb });
  void Link.addListener("bleNotify", (event) => {
    bleDevices.get(event.id)?.notify(event.characteristic, event.value);
  });
  void Link.addListener("bleDisconnected", (event) => {
    bleDevices.get(event.id)?.dropped();
  });
  void Link.addListener("usbAttached", (event) => {
    window.dispatchEvent(new CustomEvent("robotdriver-usb-attached", { detail: event }));
  });
}

export async function permitNativeUsb(id: string): Promise<NativeUsbRow> {
  return Link.usbPermit({ id });
}

/** Keep the Android screen on while a camera install or check is running. */
export async function setNativeKeepScreenOn(on: boolean): Promise<void> {
  if (!nativeLinkActive()) return;
  try {
    await Link.setKeepScreenOn({ on });
  } catch {
    /* The browser wake lock still covers Chrome. */
  }
}
