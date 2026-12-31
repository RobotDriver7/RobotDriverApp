import type { BytePort } from "./bytes";

/** Confirmed in HUENIT arm firmware 2.1.0 strings: Nordic UART Service. */
export const NUS_SERVICE = "6e400001-b5a3-f393-e0a9-e50e24dcca9e";
export const NUS_RX = "6e400002-b5a3-f393-e0a9-e50e24dcca9e";
export const NUS_TX = "6e400003-b5a3-f393-e0a9-e50e24dcca9e";
export const BLE_NAME_PREFIX = "HUENIT";
/** Web Bluetooth does not expose ATT MTU. 20 bytes is the safe fallback payload. */
export const DEFAULT_BLE_CHUNK = 20;
/** Official Android app waits 600 ms after GATT connect before MTU and service discovery. */
export const BLE_CONNECT_SETTLE_MS = 600;
/** Official Android app waits 800 ms after the notify subscription before calling the link ready. */
export const BLE_POST_SUBSCRIBE_MS = 800;
/** Official Android app keeps at least 150 ms between command writes. */
export const BLE_COMMAND_GAP_MS = 150;
/** A write-with-response that never finishes must not freeze the jog queue. */
export const BLE_WRITE_TIMEOUT_MS = 2500;
export const BLE_RECONNECT_TRIES = 3;
/** Official Android app requests ATT MTU 247. Web Bluetooth cannot request or read MTU. */
export const OFFICIAL_BLE_MTU = 247;
const REMEMBER_KEY = "huenit-ble-device";
const DIAG_KEY = "huenit-ble-log";
export const BLE_DIAG_LIMIT = 2000;
const DIAG_LIMIT = BLE_DIAG_LIMIT;

export interface BleCharacteristic extends EventTarget {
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
  writeValueWithResponse?(value: BufferSource): Promise<void>;
  startNotifications(): Promise<BleCharacteristic>;
  readValue?(): Promise<DataView>;
  readonly value?: DataView;
}

export interface BleService {
  readonly uuid: string;
  getCharacteristic(uuid: string): Promise<BleCharacteristic>;
  getCharacteristics(): Promise<BleCharacteristic[]>;
}

export interface BleServer {
  readonly connected: boolean;
  connect(): Promise<BleServer>;
  disconnect(): void;
  getPrimaryService(uuid: string): Promise<BleService>;
  getPrimaryServices(): Promise<BleService[]>;
}

export interface BleDevice extends EventTarget {
  readonly id: string;
  readonly name?: string;
  readonly gatt?: BleServer;
  watchAdvertisements?(options?: { signal?: AbortSignal }): Promise<void>;
}

interface Ble {
  requestDevice(options: {
    filters?: Array<{ namePrefix?: string; services?: string[] }>;
    optionalServices?: string[];
    acceptAllDevices?: boolean;
  }): Promise<BleDevice>;
  getDevices?(): Promise<BleDevice[]>;
  getAvailability?(): Promise<boolean>;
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

export type BleLinkState = "connected" | "reconnecting" | "disconnected";

export interface BluetoothPortOptions {
  settleMs?: number;
  postSubscribeMs?: number;
  commandGapMs?: number;
  backoffMs?: readonly number[];
  chunkSize?: number;
  reconnectTries?: number;
  writeTimeoutMs?: number;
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

export function bluetoothGetDevicesSupported(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.bluetooth?.getDevices === "function";
}

export function bluetoothGetAvailabilitySupported(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.bluetooth?.getAvailability === "function";
}

export function bluetoothWatchAdvertisementsSupported(device?: BleDevice | null): boolean {
  if (device && typeof device.watchAdvertisements === "function") return true;
  const ctor = (globalThis as { BluetoothDevice?: { prototype?: { watchAdvertisements?: unknown } } }).BluetoothDevice;
  return typeof ctor?.prototype?.watchAdvertisements === "function";
}

export async function bluetoothAdapterAvailable(): Promise<boolean | null> {
  if (!navigator.bluetooth?.getAvailability) return null;
  try {
    return await navigator.bluetooth.getAvailability();
  } catch {
    return null;
  }
}

/** Chrome requires a tap, click, or key press before the Bluetooth chooser can open. */
export function bluetoothChooserNeedsGesture(): boolean {
  if ((navigator as Navigator & { robotDriverNative?: boolean }).robotDriverNative) return false;
  const activation = (navigator as Navigator & { userActivation?: { isActive?: boolean } }).userActivation;
  return !!activation && activation.isActive === false;
}

export function huenitBleRequestOptions(): {
  filters: Array<{ namePrefix?: string; services?: string[] }>;
  optionalServices: string[];
} {
  return {
    filters: [{ namePrefix: BLE_NAME_PREFIX }, { namePrefix: "Huenit" }, { services: [NUS_SERVICE] }],
    optionalServices: [NUS_SERVICE],
  };
}

export function rememberedBleLabel(): string {
  const remembered = rememberedBleDevice();
  return remembered?.name || "HUENIT_xxxx";
}

export const BLE_PERMISSION_HELP =
  "Bluetooth permission is needed. On Android open Settings > Apps > Chrome > Permissions > Nearby devices, and Location on older Android. Turn Bluetooth on. In Chrome, open RobotDriver, tap the lock icon > Permissions > Bluetooth, then tap Allow Bluetooth.";

export const BLE_NO_ARM_HELP =
  "No arm picked, tap Allow Bluetooth and choose HUENIT_xxxx.";

export const BLE_ADAPTER_OFF_HELP =
  "Bluetooth is off. Turn Bluetooth on, then tap Allow Bluetooth.";

export const BLE_NOT_ADVERTISING_HELP =
  "The arm is not advertising. Hold the arm button until it blinks blue, then connect within 60 seconds.";

export const BLE_OTHER_APP_HELP =
  "Another app may be holding the connection. Close the HUENIT app, then tap Allow Bluetooth.";

export const BLE_FLAG_HELP =
  "Chrome can remember a chosen arm only when navigator.bluetooth.getDevices is available. Public Chromium docs list getDevices from Chrome 83 and watchAdvertisements from Chrome 85 on Android, both behind flags: chrome://flags/#enable-web-bluetooth-new-permissions-backend for persistent permissions, and chrome://flags/#enable-experimental-web-platform-features for getDevices and watchAdvertisements. Those flags are off by default, and Chrome has removed expired flags from the flags page in some versions. This page checks for the APIs and otherwise asks you to tap Allow Bluetooth.";

export const BLE_PWA_HELP =
  "Adding RobotDriver to the home screen does not keep Bluetooth permission. Chrome still asks you to choose the arm after a reload unless its experimental persistent Bluetooth permission is on.";

export function explainBleError(error: unknown, rememberedName = rememberedBleLabel()): string {
  const name = error instanceof DOMException || error instanceof Error ? error.name : "";
  const message = error instanceof Error ? error.message : String(error ?? "");
  const choose = rememberedName && rememberedName !== "HUENIT" ? rememberedName : "HUENIT_xxxx";
  if (/bluetooth is off|adapter is (off|unavailable)|getAvailability/i.test(message)) return BLE_ADAPTER_OFF_HELP;
  if (name === "NotFoundError" || /cancel|no device selected|user cancelled|chooser/i.test(message)) {
    return `No arm picked, tap Allow Bluetooth and choose ${choose}.`;
  }
  if (
    name === "SecurityError" ||
    name === "NotAllowedError" ||
    /user gesture|permission|not allowed|access denied/i.test(message)
  ) {
    return BLE_PERMISSION_HELP;
  }
  if (/held|already connected|in use|another (app|program)|huenit app/i.test(message)) return BLE_OTHER_APP_HELP;
  if (/advertis|not in range|out of range|asleep|networkerror|gatt.*(fail|disconnect|error)|connection attempt failed/i.test(message)) {
    return `${BLE_NOT_ADVERTISING_HELP} ${BLE_OTHER_APP_HELP}`;
  }
  if (message) return message;
  return `No arm picked, tap Allow Bluetooth and choose ${choose}.`;
}

export async function waitForBleAdvertisement(device: BleDevice, timeoutMs = 12000): Promise<boolean> {
  if (typeof device.watchAdvertisements !== "function") return false;
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), Math.max(0, timeoutMs));
  try {
    await new Promise<void>((resolve, reject) => {
      const finish = (error?: unknown) => {
        device.removeEventListener("advertisementreceived", onAdvertisement);
        abort.signal.removeEventListener("abort", onAbort);
        if (error) reject(error);
        else resolve();
      };
      const onAdvertisement = () => finish();
      const onAbort = () => finish(new Error("The arm did not advertise in time."));
      device.addEventListener("advertisementreceived", onAdvertisement);
      abort.signal.addEventListener("abort", onAbort);
      void device.watchAdvertisements!({ signal: abort.signal }).catch((error) => finish(error));
    });
    logBle(`advertisement heard for ${device.name || device.id}`);
    return true;
  } catch (error) {
    logBle(`watchAdvertisements ended: ${error instanceof Error ? error.message : "unknown"}`);
    return false;
  } finally {
    clearTimeout(timer);
    abort.abort();
  }
}

export async function findGrantedHuenitDevice(): Promise<BleDevice | null> {
  const remembered = rememberedBleDevice();
  const devices = await previouslyGrantedBleDevices();
  if (remembered) {
    const match = devices.find((item) => item.id === remembered.id);
    if (match) return match;
  }
  return (
    devices.find((item) => (item.name || "").toUpperCase().startsWith(BLE_NAME_PREFIX)) ??
    devices.find((item) => (item.name || "").toLowerCase().startsWith("huenit")) ??
    null
  );
}

export async function bluetoothPermissionReport(): Promise<string> {
  const lines: string[] = [];
  lines.push(`Web Bluetooth: ${bluetoothSupported() ? "available" : "not available"}`);
  const adapter = await bluetoothAdapterAvailable();
  lines.push(
    adapter === null
      ? "Bluetooth adapter: getAvailability is not available in this browser"
      : `Bluetooth adapter: ${adapter ? "available" : "off or unavailable"}`,
  );
  lines.push(`getDevices: ${bluetoothGetDevicesSupported() ? "supported" : "not supported"}`);
  lines.push(`watchAdvertisements: ${bluetoothWatchAdvertisementsSupported() ? "supported" : "not supported"}`);
  const remembered = rememberedBleDevice();
  lines.push(remembered ? `Remembered arm: ${remembered.name} (${remembered.id})` : "Remembered arm: none");
  if (!bluetoothGetDevicesSupported()) {
    lines.push("Granted devices: Chrome has not exposed getDevices, so a reconnect needs Allow Bluetooth.");
  } else {
    try {
      const devices = await previouslyGrantedBleDevices();
      if (!devices.length) lines.push("Granted devices: none");
      for (const device of devices) {
        lines.push(`Granted device: ${device.name || "unnamed"} (${device.id})`);
      }
    } catch (error) {
      lines.push(`Granted devices: ${explainBleError(error)}`);
    }
  }
  lines.push(BLE_FLAG_HELP);
  lines.push(BLE_PWA_HELP);
  return lines.join("\n");
}

export function formatBleScan(name: string, rows: BleScanRow[]): string {
  const lines = [name, `Characteristics: ${rows.length}`];
  rows.forEach((row, index) => {
    lines.push(`${index + 1}. service ${row.service}`);
    lines.push(`   characteristic ${row.characteristic}`);
    lines.push(`   properties ${row.properties || "none"}`);
  });
  if (!rows.length) lines.push("No characteristics reported.");
  return lines.join("\n");
}

export function bleScanStatusText(result: { rows: BleScanRow[]; stayedConnected: boolean }): string {
  const count = result.rows.length;
  const noun = count === 1 ? "characteristic" : "characteristics";
  if (result.stayedConnected) {
    return `Scan listed ${count} ${noun} on the open connection. The arm link stayed connected.`;
  }
  return `Scan only lists characteristics and then disconnects. ${count} ${noun} listed. The arm is still Offline. Tap Connect now to connect.`;
}

export function propsOf(characteristic: BleCharacteristic): string {
  const flags = [];
  if (characteristic.properties.read) flags.push("read");
  if (characteristic.properties.write) flags.push("write");
  if (characteristic.properties.writeWithoutResponse) flags.push("writeWithoutResponse");
  if (characteristic.properties.notify) flags.push("notify");
  if (characteristic.properties.indicate) flags.push("indicate");
  return flags.join(", ") || "none";
}

export function bleWriteMode(characteristic: BleCharacteristic): "without-response" | "with-response" {
  if (characteristic.properties.write) return "with-response";
  if (characteristic.properties.writeWithoutResponse && characteristic.writeValueWithoutResponse) {
    return "without-response";
  }
  return "with-response";
}

export function frameBleLine(data: Uint8Array, ending: "\n" | "\r\n" = "\n"): Uint8Array {
  if (data.byteLength === 0) return data;
  let body = data;
  const last = data[data.byteLength - 1];
  if (last === 0x0a) body = data.subarray(0, data.byteLength - (data.byteLength > 1 && data[data.byteLength - 2] === 0x0d ? 2 : 1));
  else if (last === 0x0d) body = data.subarray(0, data.byteLength - 1);
  const suffix = ending === "\r\n" ? [0x0d, 0x0a] : [0x0a];
  const framed = new Uint8Array(body.byteLength + suffix.length);
  framed.set(body);
  framed.set(suffix, body.byteLength);
  return framed;
}

export function chunkBleBytes(data: Uint8Array, size = DEFAULT_BLE_CHUNK): Uint8Array[] {
  const chunkSize = Math.max(1, size);
  const chunks: Uint8Array[] = [];
  for (let offset = 0; offset < data.byteLength; offset += chunkSize) {
    const slice = data.subarray(offset, Math.min(data.byteLength, offset + chunkSize));
    const chunk = new Uint8Array(slice.byteLength);
    chunk.set(slice);
    chunks.push(chunk);
  }
  return chunks;
}

export function isBleDisconnectError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return /gatt server is disconnected|gatt.*disconnect|bluetooth disconnected|networkerror|not connected/i.test(message);
}

export type ArmFailureKind = "bluetooth-disconnected" | "no-reply" | "other";

export function classifyArmFailure(message: string): ArmFailureKind {
  if (isBleDisconnectError(message) || /bluetooth disconnected|gatt server is disconnected/i.test(message)) {
    return "bluetooth-disconnected";
  }
  if (/timed out|no reply|did not answer|raw reply: none|no replies over bluetooth/i.test(message)) return "no-reply";
  return "other";
}

export const BLUETOOTH_DISCONNECTED_HINT =
  "Bluetooth disconnected. Keep the phone close, make sure the HUENIT phone app is closed and not connected, then tap Reconnect.";

export const NO_REPLY_HINT =
  "The arm did not answer. Another program may be holding it, such as HUENIT LAB, HUENIT Studio, or a firmware update. Close that program, power-cycle the arm, wait 5 seconds, then reconnect.";

export const BLE_NO_REPLY_HINT =
  "Commands reach the arm, but it doesn't send replies over Bluetooth. Streaming works in timed mode; use USB for position reads and camera.";

const diagnostics: string[] = [];
const diagnosticListeners = new Set<() => void>();
let diagnosticsLoaded = false;

function loadDiagnostics(): void {
  if (diagnosticsLoaded) return;
  diagnosticsLoaded = true;
  try {
    const raw = localStorage.getItem(DIAG_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return;
    for (const line of parsed) {
      if (typeof line === "string") diagnostics.push(line);
    }
    if (diagnostics.length > DIAG_LIMIT) diagnostics.splice(0, diagnostics.length - DIAG_LIMIT);
  } catch {
    // A blocked or private store still keeps the in-memory log.
  }
}

function saveDiagnostics(): void {
  try {
    localStorage.setItem(DIAG_KEY, JSON.stringify(diagnostics));
  } catch {
    // Quota or private mode. The in-memory log is still available until reload.
  }
}

export function bleDiagnosticLog(): string {
  loadDiagnostics();
  return diagnostics.join("\n");
}

export function onBleDiagnostics(listener: () => void): () => void {
  diagnosticListeners.add(listener);
  return () => diagnosticListeners.delete(listener);
}

/** Restore the saved log the way a page reload does. */
export function reloadBleDiagnosticsFromStore(): void {
  diagnostics.length = 0;
  diagnosticsLoaded = false;
  loadDiagnostics();
}

export function clearBleDiagnostics(): void {
  loadDiagnostics();
  diagnostics.length = 0;
  try {
    localStorage.removeItem(DIAG_KEY);
  } catch {
    // Ignore a blocked store.
  }
  for (const listener of diagnosticListeners) listener();
}

function stamp(): string {
  return new Date().toISOString();
}

export function logBle(line: string): void {
  loadDiagnostics();
  diagnostics.push(`${stamp()}  ${line}`);
  if (diagnostics.length > DIAG_LIMIT) diagnostics.splice(0, diagnostics.length - DIAG_LIMIT);
  saveDiagnostics();
  for (const listener of diagnosticListeners) listener();
}

/** Listen mode may send only this non-motion query. */
export function listenCommandAllowed(command: string): boolean {
  return command.trim().toUpperCase() === "M115";
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function bytesPreview(data: Uint8Array): string {
  const ascii = Array.from(data, (byte) => (byte >= 32 && byte < 127 ? String.fromCharCode(byte) : ".")).join("");
  const hex = Array.from(data, (byte) => byte.toString(16).padStart(2, "0")).join(" ");
  return `${ascii}  [${hex}]`;
}

export class BluetoothSerialPort implements BytePort {
  private onChunk: ((chunk: Uint8Array) => void) | null = null;
  private onClose: ((reason?: string) => void) | null = null;
  private writeChar: BleCharacteristic | null = null;
  private notifyChar: BleCharacteristic | null = null;
  private device: BleDevice | null = null;
  private closed = false;
  private intentional = false;
  private closeNotified = false;
  private linkUp = false;
  private pendingDrop: string | null = null;
  private recoverPromise: Promise<void> | null = null;
  private writeQueue: Promise<void> = Promise.resolve();
  private writeEpoch = 0;
  private writeModeOverride: "without-response" | null = null;
  private pendingChunks: Uint8Array[] = [];
  private lineEnding: "\n" | "\r\n" = "\n";
  notificationCount = 0;
  private lastWriteAt = 0;
  private readonly settleMs: number;
  private readonly postSubscribeMs: number;
  private readonly commandGapMs: number;
  private readonly backoffMs: readonly number[];
  private readonly chunkSize: number;
  private readonly reconnectTries: number;
  private readonly writeTimeoutMs: number;
  private readonly linkListeners = new Set<(state: BleLinkState, reason?: string) => void>();
  private readonly reconnectListeners = new Set<() => void>();
  private readonly onGattDisconnected = (): void => {
    this.handleDrop("gattserverdisconnected");
  };
  private readonly onNotify = (event: Event): void => {
    const source = (event.target as BleCharacteristic | null) ?? this.notifyChar;
    const value = source?.value ?? this.notifyChar?.value;
    if (!value) {
      logBle("notify 0 bytes");
      return;
    }
    const chunk = new Uint8Array(value.byteLength);
    chunk.set(new Uint8Array(value.buffer, value.byteOffset, value.byteLength));
    this.notificationCount += 1;
    const hex = Array.from(chunk, (byte) => byte.toString(16).padStart(2, "0")).join(" ");
    logBle(`notify ${chunk.byteLength} bytes ${hex} ${bytesPreview(chunk)}`);
    if (this.onChunk) this.onChunk(chunk);
    else this.pendingChunks.push(chunk);
  };
  scan: BleScanRow[] = [];

  constructor(options: BluetoothPortOptions = {}) {
    this.settleMs = options.settleMs ?? BLE_CONNECT_SETTLE_MS;
    this.postSubscribeMs = options.postSubscribeMs ?? BLE_POST_SUBSCRIBE_MS;
    this.commandGapMs = options.commandGapMs ?? BLE_COMMAND_GAP_MS;
    this.backoffMs = options.backoffMs ?? [400, 800, 1600];
    this.chunkSize = options.chunkSize ?? DEFAULT_BLE_CHUNK;
    this.reconnectTries = options.reconnectTries ?? BLE_RECONNECT_TRIES;
    this.writeTimeoutMs = options.writeTimeoutMs ?? BLE_WRITE_TIMEOUT_MS;
  }

  /** Drop a hung write so the next jog line can be sent. Does not move the arm. */
  abandonHungWrites(): void {
    this.writeEpoch += 1;
    this.writeQueue = Promise.resolve();
    logBle("write queue reset after a hung Bluetooth write");
  }

  onLinkState(listener: (state: BleLinkState, reason?: string) => void): () => void {
    this.linkListeners.add(listener);
    return () => this.linkListeners.delete(listener);
  }

  onReconnected(listener: () => void): () => void {
    this.reconnectListeners.add(listener);
    return () => this.reconnectListeners.delete(listener);
  }

  get connected(): boolean {
    return this.linkUp && !!this.device?.gatt?.connected && !this.closed;
  }

  /** True while this port still owns the GATT link, including a reconnect. */
  get holdingLink(): boolean {
    return !!this.device && !this.closed && !this.intentional;
  }

  async connect(options: { acceptAll?: boolean; device?: BleDevice } = {}): Promise<string> {
    const device =
      options.device ??
      (await this.requestDevice(options.acceptAll === true));
    if (!device.gatt) throw new Error("That Bluetooth device has no GATT server.");
    this.intentional = false;
    this.closed = false;
    this.closeNotified = false;
    this.device = device;
    this.listenDisconnect(device);
    logBle(`connect start ${device.name || device.id}`);
    const server = await device.gatt.connect();
    logBle(`gatt connected ${device.name || device.id}`);
    await sleep(this.settleMs);
    if (!device.gatt.connected) {
      this.handleDrop("disconnected during connect settle");
      await this.recover();
    }
    await this.bindGatt(server);
    rememberBleDevice(device.id, device.name || "HUENIT");
    await sleep(this.postSubscribeMs);
    if (!device.gatt.connected) {
      this.handleDrop("disconnected during post-subscribe wait");
      await this.recover();
    }
    this.linkUp = true;
    this.emitLink("connected");
    logBle(
      `ready official MTU ${OFFICIAL_BLE_MTU} cannot be requested by Web Bluetooth; whole-line write with ${this.chunkSize}-byte fallback; write=${this.writeChar ? bleWriteMode(this.writeChar) : "none"}; line ending LF`,
    );
    return device.name || "HUENIT Bluetooth";
  }

  async reconnectRemembered(waitMs = 12000): Promise<string | null> {
    if (!navigator.bluetooth) throw new Error("Web Bluetooth is not available in this browser.");
    const available = await bluetoothAdapterAvailable();
    if (available === false) throw new Error(BLE_ADAPTER_OFF_HELP);
    if (!bluetoothGetDevicesSupported()) {
      logBle("reconnect skipped requestDevice; getDevices is not available");
      return null;
    }
    const device = await findGrantedHuenitDevice();
    if (!device) {
      logBle("reconnect found no previously granted HUENIT device");
      return null;
    }
    logBle(`reconnect using granted device ${device.name || device.id}`);
    try {
      return await this.connect({ device });
    } catch (error) {
      logBle(`granted connect failed: ${error instanceof Error ? error.message : "unknown"}`);
      if (!bluetoothWatchAdvertisementsSupported(device)) throw error;
      const heard = await waitForBleAdvertisement(device, waitMs);
      if (!heard) throw error;
      return this.connect({ device });
    }
  }

  async start(onChunk: (chunk: Uint8Array) => void, onClose: (reason?: string) => void): Promise<void> {
    this.onChunk = onChunk;
    this.onClose = onClose;
    const queued = this.pendingChunks.splice(0);
    for (const chunk of queued) onChunk(chunk);
    if (this.pendingDrop && !this.linkUp) {
      const reason = this.pendingDrop;
      this.pendingDrop = null;
      this.handleDrop(reason);
    } else {
      this.pendingDrop = null;
    }
  }

  async resubscribeNotifications(): Promise<void> {
    if (!this.device?.gatt?.connected) throw new Error("Bluetooth is not connected.");
    await this.bindGatt(this.device.gatt);
    logBle("resubscribed notifications on the current notify characteristic");
  }

  /** Re-read services on the open GATT server. Does not connect or disconnect. */
  async refreshServices(): Promise<BleScanRow[]> {
    const server = this.device?.gatt;
    if (!server?.connected) throw new Error("Bluetooth is not connected.");
    this.scan = await scanServices(server);
    for (const row of this.scan) logBle(`scan ${row.service}  ${row.characteristic}  ${row.properties}`);
    logBle("scan used the existing connection and left the link open");
    return this.scan;
  }

  get deviceName(): string {
    return this.device?.name || "Bluetooth arm";
  }

  /**
   * Official app sends no M1711 and does not poll the notify characteristic.
   * M115 asks for a reply without moving the arm.
   */
  async probeForReplies(): Promise<boolean> {
    logBle("probe: official sequence, write with response, LF; no M1711");
    this.lineEnding = "\n";
    const writeSize = (this.writeChar as BleCharacteristic & { maxWriteWithoutResponseSize?: number } | null)
      ?.maxWriteWithoutResponseSize;
    logBle(
      writeSize
        ? `probe: browser reports max write-without-response ${writeSize} bytes; Web Bluetooth cannot request MTU`
        : "probe: browser does not expose negotiated MTU; Chrome Android still requests a larger MTU on its own",
    );
    logBle(
      `probe: notify props ${this.notifyChar ? propsOf(this.notifyChar) : "missing"}; CCCD is notifications, same as the official app`,
    );
    for (const command of ["M115", "M1008 A3", "M1008 A2", "M1114"]) {
      const before = this.notificationCount;
      await this.write(new TextEncoder().encode(`${command}\n`));
      await sleep(500);
      const gained = this.notificationCount - before;
      logBle(`probe: ${command} -> ${gained} notification(s)`);
      if (this.notificationCount > 0) return true;
    }
    logBle("probe: no notifications after M115, M1008 A3, M1008 A2, or M1114");
    return false;
  }

  async write(data: Uint8Array): Promise<void> {
    const framed = frameBleLine(data, this.lineEnding);
    const epoch = this.writeEpoch;
    const run = this.writeQueue.then(() => {
      if (epoch !== this.writeEpoch) throw new Error("Bluetooth write was reset");
      return this.writeNow(framed);
    });
    this.writeQueue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  async close(): Promise<void> {
    this.intentional = true;
    this.closed = true;
    this.linkUp = false;
    logBle("close requested");
    try {
      this.device?.gatt?.disconnect();
    } catch {
      // Already gone.
    }
    this.device?.removeEventListener("gattserverdisconnected", this.onGattDisconnected);
    this.notifyChar?.removeEventListener("characteristicvaluechanged", this.onNotify);
    this.device = null;
    this.writeChar = null;
    this.notifyChar = null;
    this.onChunk = null;
    this.pendingChunks = [];
    this.emitLink("disconnected", "closed");
  }

  private async requestDevice(acceptAll: boolean): Promise<BleDevice> {
    if (!navigator.bluetooth) throw new Error("Web Bluetooth is not available in this browser.");
    if (bluetoothChooserNeedsGesture()) {
      throw new DOMException("Bluetooth chooser needs a tap.", "SecurityError");
    }
    return navigator.bluetooth.requestDevice(acceptAll ? { acceptAllDevices: true, optionalServices: [NUS_SERVICE] } : huenitBleRequestOptions());
  }

  private listenDisconnect(device: BleDevice): void {
    device.removeEventListener("gattserverdisconnected", this.onGattDisconnected);
    device.addEventListener("gattserverdisconnected", this.onGattDisconnected);
  }

  private async bindGatt(server: BleServer): Promise<void> {
    this.scan = await scanServices(server);
    for (const row of this.scan) {
      logBle(`service ${row.service}  char ${row.characteristic}  ${row.properties}`);
    }
    let service: BleService;
    try {
      service = await server.getPrimaryService(NUS_SERVICE);
    } catch {
      throw new Error(
        "Connected, but the Nordic UART service from firmware 2.1.0 was not found. Open Bluetooth diagnostics and scan services.",
      );
    }
    const previousNotify = this.notifyChar;
    this.writeChar = await service.getCharacteristic(NUS_RX);
    const notifyChar = await service.getCharacteristic(NUS_TX);
    if (previousNotify && previousNotify !== notifyChar) {
      previousNotify.removeEventListener("characteristicvaluechanged", this.onNotify);
    }
    this.notifyChar = notifyChar;
    this.notifyChar.removeEventListener("characteristicvaluechanged", this.onNotify);
    this.notifyChar.addEventListener("characteristicvaluechanged", this.onNotify);
    const subscribed = await this.notifyChar.startNotifications();
    const notifyReady = subscribed?.properties?.notify ?? this.notifyChar.properties.notify;
    logBle(
      `uart write ${this.writeChar.uuid} ${propsOf(this.writeChar)}; notify ${this.notifyChar.uuid} ${propsOf(this.notifyChar)}; listener attached before subscribe; startNotifications resolved; browser notify=${notifyReady ? "yes" : "no"}`,
    );
    if (!notifyReady) logBle("notify characteristic does not report the notify property after subscribe");
  }

  private handleDrop(reason: string): void {
    if (this.intentional || this.closed) return;
    if (!this.linkUp && this.recoverPromise) return;
    this.linkUp = false;
    logBle(`disconnect ${reason}; gatt.connected=${this.device?.gatt?.connected ?? false}`);
    this.emitLink("reconnecting", reason);
    if (!this.onClose && !this.onChunk) this.pendingDrop = reason;
    void this.recover().catch(() => undefined);
  }

  private recover(): Promise<void> {
    if (this.recoverPromise) return this.recoverPromise;
    this.recoverPromise = this.reconnectWithBackoff().finally(() => {
      this.recoverPromise = null;
    });
    return this.recoverPromise;
  }

  private async reconnectWithBackoff(): Promise<void> {
    const device = this.device;
    if (!device?.gatt) {
      this.failClosed("Bluetooth disconnected");
      throw new Error("Bluetooth disconnected");
    }
    this.emitLink("reconnecting", "Bluetooth disconnected");
    let lastError: unknown = null;
    for (let attempt = 1; attempt <= this.reconnectTries; attempt++) {
      const wait = this.backoffMs[attempt - 1] ?? this.backoffMs[this.backoffMs.length - 1] ?? 400;
      logBle(`reconnect attempt ${attempt}/${this.reconnectTries}`);
      await sleep(wait);
      if (this.intentional || this.closed) throw new Error("Bluetooth disconnected");
      try {
        const server = device.gatt.connected ? device.gatt : await device.gatt.connect();
        await sleep(this.settleMs);
        await this.bindGatt(server);
        await sleep(this.postSubscribeMs);
        if (!device.gatt.connected) throw new Error("GATT Server is disconnected");
        this.linkUp = true;
        this.closed = false;
        this.pendingDrop = null;
        logBle(`reconnect ok on attempt ${attempt}`);
        this.emitLink("connected", "reconnected");
        for (const listener of this.reconnectListeners) listener();
        return;
      } catch (error) {
        lastError = error;
        logBle(`reconnect failed ${attempt}: ${error instanceof Error ? error.message : "unknown"}`);
      }
    }
    this.failClosed("Bluetooth disconnected");
    throw lastError instanceof Error ? lastError : new Error("Bluetooth disconnected");
  }

  private failClosed(reason: string): void {
    this.closed = true;
    this.linkUp = false;
    this.emitLink("disconnected", reason);
    if (this.closeNotified) return;
    this.closeNotified = true;
    if (this.onClose) this.onClose(reason);
    else this.pendingDrop = reason;
  }

  private gattConnected(): boolean {
    return !!this.device?.gatt?.connected;
  }

  private async writeNow(data: Uint8Array): Promise<void> {
    if (this.intentional) throw new Error("Bluetooth is not connected.");
    if (!this.gattConnected() || !this.writeChar) {
      logBle("write saw gatt disconnected; reconnecting without replaying the old move");
      this.handleDrop("write found GATT disconnected");
      await this.recover();
      throw new Error("Bluetooth disconnected");
    }
    try {
      await this.writeChunks(data);
    } catch (error) {
      const timedOut = error instanceof Error && /timed out/i.test(error.message);
      if (timedOut && this.gattConnected()) {
        logBle("write timed out; reconnecting without replaying the old move");
        this.abandonHungWrites();
        this.handleDrop("Bluetooth write timed out");
        await this.recover();
        throw error instanceof Error ? error : new Error("Bluetooth write timed out");
      }
      if (!isBleDisconnectError(error) && this.gattConnected()) throw error;
      logBle(`write failed: ${error instanceof Error ? error.message : "unknown"}; reconnecting without replaying the old move`);
      this.handleDrop("write failed because GATT disconnected");
      await this.recover();
      throw error instanceof Error ? error : new Error("Bluetooth disconnected");
    }
  }

  private async writeChunks(data: Uint8Array): Promise<void> {
    const characteristic = this.writeChar;
    if (!characteristic) throw new Error("Bluetooth is not connected.");
    const mode = this.writeModeOverride ?? bleWriteMode(characteristic);
    const gap = this.commandGapMs - (Date.now() - this.lastWriteAt);
    if (this.lastWriteAt > 0 && gap > 0) await sleep(gap);
    if (data.byteLength > this.chunkSize) {
      try {
        await this.writeOne(characteristic, data, mode);
        this.lastWriteAt = Date.now();
        return;
      } catch (error) {
        if (isBleDisconnectError(error) || !this.gattConnected()) throw error;
        if (error instanceof Error && /timed out/i.test(error.message)) throw error;
        logBle(
          `whole-line write failed (${error instanceof Error ? error.message : "unknown"}); falling back to ${this.chunkSize}-byte chunks`,
        );
      }
    }
    for (const chunk of chunkBleBytes(data, this.chunkSize)) {
      if (!this.gattConnected()) throw new Error("GATT Server is disconnected");
      await this.writeOne(characteristic, chunk, mode);
    }
    this.lastWriteAt = Date.now();
  }

  private async writeOne(
    characteristic: BleCharacteristic,
    chunk: Uint8Array,
    mode: "without-response" | "with-response",
  ): Promise<void> {
    logBle(`write ${mode} ${chunk.byteLength}B ${bytesPreview(chunk)}`);
    const payload = new Uint8Array(chunk.byteLength);
    payload.set(chunk);
    const source = payload as BufferSource;
    try {
      await this.writeWithTimeout(characteristic, source, mode);
    } catch (error) {
      const timedOut = error instanceof Error && /timed out/i.test(error.message);
      const canFallback = timedOut
        && mode === "with-response"
        && !!characteristic.properties.writeWithoutResponse
        && !!characteristic.writeValueWithoutResponse
        && !isBleDisconnectError(error);
      if (!canFallback) throw error;
      logBle(`write with response failed (${error instanceof Error ? error.message : "unknown"}); switching to write without response`);
      this.writeModeOverride = "without-response";
      await this.writeWithTimeout(characteristic, source, "without-response");
    }
  }

  private async writeWithTimeout(
    characteristic: BleCharacteristic,
    payload: BufferSource,
    mode: "without-response" | "with-response",
  ): Promise<void> {
    const write = mode === "without-response" && characteristic.writeValueWithoutResponse
      ? characteristic.writeValueWithoutResponse(payload)
      : characteristic.writeValueWithResponse
        ? characteristic.writeValueWithResponse(payload)
        : characteristic.writeValue(payload);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        write,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error(`Bluetooth ${mode} write timed out`)), this.writeTimeoutMs);
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  private emitLink(state: BleLinkState, reason?: string): void {
    for (const listener of this.linkListeners) listener(state, reason);
  }
}

export async function scanBluetoothDevice(live?: BluetoothSerialPort | null): Promise<{ name: string; rows: BleScanRow[]; stayedConnected: boolean }> {
  if (live?.connected) {
    const rows = await live.refreshServices();
    return { name: live.deviceName, rows, stayedConnected: true };
  }
  if (live?.holdingLink) {
    logBle("scan skipped so a reconnecting Bluetooth link is not interrupted");
    throw new Error("Bluetooth is reconnecting. The scan did not touch the link.");
  }
  if (!navigator.bluetooth) throw new Error("Web Bluetooth is not available in this browser.");
  if (bluetoothChooserNeedsGesture()) {
    throw new DOMException("Bluetooth chooser needs a tap.", "SecurityError");
  }
  const device = await navigator.bluetooth.requestDevice({
    acceptAllDevices: true,
    optionalServices: [NUS_SERVICE],
  });
  if (!device.gatt) throw new Error("That Bluetooth device has no GATT server.");
  logBle(`scan connect ${device.name || device.id}`);
  let server: BleServer | null = null;
  try {
    server = await device.gatt.connect();
    const rows = await scanServices(server);
    for (const row of rows) logBle(`scan ${row.service}  ${row.characteristic}  ${row.properties}`);
    logBle("scan mtu=not exposed by Web Bluetooth; official app requests MTU 247");
    return { name: device.name || device.id, rows, stayedConnected: false };
  } finally {
    if (server?.connected) {
      server.disconnect();
      logBle("scan disconnect");
    }
  }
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
