import type { BytePort } from "./bytes";
import { HUENIT_USB_PRODUCT_ID, HUENIT_USB_VENDOR_ID } from "./protocol";
import { usbRole } from "./usb-role";

/** FTDI vendor requests used by the FT-X chips, including the arm's FT231X. */
const SIO_RESET = 0;
const SIO_MODEM_CTRL = 1;
const SIO_SET_FLOW_CTRL = 2;
const SIO_SET_BAUD_RATE = 3;
const SIO_SET_DATA = 4;
const SIO_SET_LATENCY_TIMER = 9;
const SIO_RESET_SIO = 0;
const SIO_RESET_PURGE_RX = 1;
const SIO_RESET_PURGE_TX = 2;
/** 1 ms latency so short REPL replies are not held in the FT-X buffer. */
export const FTDI_LATENCY_MS = 1;

export interface FtdiUsbDevice {
  readonly vendorId: number;
  readonly productId: number;
  readonly serialNumber?: string;
  readonly productName?: string;
  readonly opened: boolean;
  readonly configuration: { interfaces: FtdiUsbInterface[] } | null;
  open(): Promise<void>;
  close(): Promise<void>;
  selectConfiguration(configurationValue: number): Promise<void>;
  claimInterface(interfaceNumber: number): Promise<void>;
  releaseInterface(interfaceNumber: number): Promise<void>;
  controlTransferOut(setup: FtdiControlSetup, data?: BufferSource): Promise<{ status: string }>;
  transferIn(endpointNumber: number, length: number): Promise<{ data?: DataView; status: string }>;
  transferOut(endpointNumber: number, data: BufferSource): Promise<{ status: string }>;
}

interface FtdiUsbInterface {
  interfaceNumber: number;
  alternates: Array<{
    endpoints: Array<{ endpointNumber: number; direction: "in" | "out"; type: string }>;
  }>;
}

interface FtdiControlSetup {
  requestType: "vendor";
  recipient: "device";
  request: number;
  value: number;
  index: number;
}

interface UsbApi {
  requestDevice(options: { filters?: Array<{ vendorId: number; productId?: number }>; acceptAllDevices?: boolean }): Promise<FtdiUsbDevice>;
  getDevices(): Promise<FtdiUsbDevice[]>;
  addEventListener?(type: "connect" | "disconnect", listener: (event: { device: FtdiUsbDevice }) => void): void;
}

declare global {
  interface Navigator {
    readonly usb?: UsbApi;
  }
}

export function webUsbSupported(): boolean {
  return typeof navigator !== "undefined" && !!navigator.usb;
}

/**
 * FT232BM / FT-X baud divisor. Base clock 48 MHz.
 * Matches Linux ftdi_232bm_baud_to_divisor, including the 1.0 and 1.5 special cases.
 */
export function ftdiBaudDivisor(baud: number, base = 48_000_000): number {
  const divfrac = [0, 3, 2, 4, 1, 5, 6, 7];
  const divisor3 = Math.round(base / (2 * Math.max(1, baud)));
  let divisor = divisor3 >> 3;
  divisor |= divfrac[divisor3 & 0x7]! << 14;
  if (divisor === 1) divisor = 0;
  else if (divisor === 0x4001) divisor = 1;
  return divisor;
}

/** Each FTDI bulk-in packet starts with two modem/line status bytes. */
export function stripFtdiStatus(packet: Uint8Array): Uint8Array {
  if (packet.byteLength <= 2) return new Uint8Array();
  return packet.subarray(2);
}

export function usbSerial(device: { serialNumber?: string }): string {
  return (device.serialNumber || "").toUpperCase();
}

/** Product string HUENIT_HUECAM is the camera. HUEARM and any other 0403:6015 device is the arm. */
export function isCameraUsbSerial(device: { serialNumber?: string; productName?: string }): boolean {
  return usbRole(device) === "camera";
}

export function isArmUsbSerial(device: { serialNumber?: string; productName?: string }): boolean {
  return usbRole(device) === "arm" && (usbSerial(device).includes("HUEARM") || (device.productName || "").toUpperCase().includes("HUEARM"));
}

export async function requestArmUsbDevice(): Promise<FtdiUsbDevice> {
  if (!navigator.usb) throw new Error("USB on this phone needs Chrome on Android and a USB-C cable.");
  const device = await navigator.usb.requestDevice({
    filters: [{ vendorId: HUENIT_USB_VENDOR_ID, productId: HUENIT_USB_PRODUCT_ID }],
  });
  if (usbRole(device) === "camera") throw new Error("That USB device is the camera. Use Camera USB for the camera, and USB (phone) for the arm.");
  return device;
}

export async function previouslyGrantedArmUsb(): Promise<FtdiUsbDevice | null> {
  if (!navigator.usb) return null;
  const devices = await navigator.usb.getDevices();
  return devices.find((device) =>
    device.vendorId === HUENIT_USB_VENDOR_ID
    && device.productId === HUENIT_USB_PRODUCT_ID
    && usbRole(device) === "arm",
  ) ?? null;
}

export class FtdiPort implements BytePort {
  private closed = false;
  private interfaceNumber = 0;
  private inEndpoint = 1;
  private outEndpoint = 2;
  private reading = false;

  constructor(
    private readonly device: FtdiUsbDevice,
    private baudRate: number,
    private readonly modemLines = true,
  ) {}

  async open(): Promise<void> {
    if (!this.device.opened) await this.device.open();
    if (!this.device.configuration) await this.device.selectConfiguration(1);
    const iface = this.device.configuration?.interfaces[0];
    if (!iface) throw new Error("The USB arm has no interface to claim.");
    this.interfaceNumber = iface.interfaceNumber;
    await this.device.claimInterface(this.interfaceNumber);
    const endpoints = iface.alternates[0]?.endpoints ?? [];
    const inbound = endpoints.find((endpoint) => endpoint.direction === "in" && endpoint.type === "bulk");
    const outbound = endpoints.find((endpoint) => endpoint.direction === "out" && endpoint.type === "bulk");
    if (!inbound || !outbound) throw new Error("The USB arm is missing its bulk endpoints.");
    this.inEndpoint = inbound.endpointNumber;
    this.outEndpoint = outbound.endpointNumber;
    await this.control(SIO_RESET, SIO_RESET_SIO);
    await this.control(SIO_RESET, SIO_RESET_PURGE_RX);
    await this.control(SIO_RESET, SIO_RESET_PURGE_TX);
    await this.applyLineSettings();
  }

  async setBaud(baudRate: number): Promise<void> {
    this.baudRate = baudRate;
    await this.control(SIO_RESET, SIO_RESET_PURGE_RX);
    await this.control(SIO_RESET, SIO_RESET_PURGE_TX);
    await this.applyLineSettings();
  }

  /** Baud, 8N1, no flow control, 1 ms latency, and the modem lines for this port. */
  private async applyLineSettings(): Promise<void> {
    const divisor = ftdiBaudDivisor(this.baudRate);
    // FT-X puts the port in the low byte of wIndex and divisor bits 16+ in the high byte.
    // 115200 is divisor 0x001a, so wIndex is the port number, 1 for this single-port chip.
    const port = this.interfaceNumber + 1;
    await this.control(SIO_SET_BAUD_RATE, divisor & 0xffff, ((divisor >> 16) << 8) | port, true);
    // 8 data bits, no parity, 1 stop bit.
    await this.control(SIO_SET_DATA, 8);
    await this.control(SIO_SET_FLOW_CTRL, 0);
    await this.control(SIO_SET_LATENCY_TIMER, FTDI_LATENCY_MS);
    // DTR and RTS on for the arm. The camera resets if those lines pulse, so leave them off there.
    // wValue high byte is the mask, low byte is the value.
    await this.control(SIO_MODEM_CTRL, this.modemLines ? 0x0303 : 0x0300);
  }

  /** FTDI modem lines. High byte is the mask, low byte is DTR bit 0 and RTS bit 1. */
  async setSignals(signals: { dataTerminalReady?: boolean; requestToSend?: boolean }): Promise<void> {
    let value = 0x0300;
    if (signals.dataTerminalReady) value |= 0x0001;
    if (signals.requestToSend) value |= 0x0002;
    await this.control(SIO_MODEM_CTRL, value);
  }

  async start(onChunk: (chunk: Uint8Array) => void, onClose: (reason?: string) => void): Promise<void> {
    this.reading = true;
    void this.pump(onChunk, onClose);
  }

  async write(data: Uint8Array): Promise<void> {
    if (this.closed) throw new Error("USB serial is closed.");
    const result = await this.device.transferOut(this.outEndpoint, data as BufferSource);
    if (result.status !== "ok") throw new Error("USB write to the arm failed.");
  }

  async close(): Promise<void> {
    this.closed = true;
    this.reading = false;
    try {
      await this.device.releaseInterface(this.interfaceNumber);
    } catch {
      // Already released.
    }
    try {
      await this.device.close();
    } catch {
      // Already closed.
    }
  }

  private async control(request: number, value: number, index = 0, rawIndex = false): Promise<void> {
    const result = await this.device.controlTransferOut({
      requestType: "vendor",
      recipient: "device",
      request,
      value,
      // Single-port FTDI uses port index 1. Baud rate puts the high divisor bits in wIndex.
      index: rawIndex ? index : this.interfaceNumber + 1,
    });
    if (result.status !== "ok") throw new Error("The USB arm rejected a setup command.");
  }

  private async pump(onChunk: (chunk: Uint8Array) => void, onClose: (reason?: string) => void): Promise<void> {
    while (this.reading && !this.closed) {
      try {
        const result = await this.device.transferIn(this.inEndpoint, 64);
        if (result.status !== "ok" || !result.data) {
          await new Promise((resolve) => setTimeout(resolve, 8));
          continue;
        }
        const packet = new Uint8Array(result.data.buffer, result.data.byteOffset, result.data.byteLength);
        const payload = stripFtdiStatus(packet);
        if (payload.byteLength) onChunk(payload);
      } catch (error) {
        if (this.closed) return;
        this.closed = true;
        onClose(error instanceof Error ? error.message : "USB arm disconnected");
        return;
      }
    }
  }
}
