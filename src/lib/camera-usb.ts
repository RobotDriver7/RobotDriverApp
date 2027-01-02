import type { BytePort } from "./bytes";
import { FtdiPort, isArmUsbSerial, isCameraUsbSerial, type FtdiUsbDevice } from "./ftdi";
import { JpegAssembler } from "./jpeg";
import { HUENIT_USB_PRODUCT_ID, HUENIT_USB_VENDOR_ID } from "./protocol";
import { STOCK_CAMERA } from "./stock-camera";

/**
 * Phone camera USB. The K210 has no native USB device controller, so the
 * camera USB-C port is a USB-serial bridge. Firmware 2.1.0 says
 * "plc: console path ready (USB-C direct)" and exposes a MicroPython REPL.
 * The bridge chip and VID/PID are not named in that firmware or in LAB.
 * CH340 (1A86:7523) is the usual K210 bridge, so the driver handles CH340
 * and CDC, then reports the VID/PID the phone actually saw.
 */
export const CAMERA_USB_BAUD = STOCK_CAMERA.cameraUsbBaud;

interface UsbEndpoint {
  endpointNumber: number;
  direction: "in" | "out";
  type: string;
}

interface UsbInterface {
  interfaceNumber: number;
  alternates: Array<{ interfaceClass: number; endpoints: UsbEndpoint[] }>;
}

interface UsbDevice {
  readonly vendorId: number;
  readonly productId: number;
  readonly serialNumber?: string;
  readonly opened: boolean;
  readonly configuration: { interfaces: UsbInterface[] } | null;
  open(): Promise<void>;
  close(): Promise<void>;
  selectConfiguration(configurationValue: number): Promise<void>;
  claimInterface(interfaceNumber: number): Promise<void>;
  releaseInterface(interfaceNumber: number): Promise<void>;
  controlTransferOut(setup: {
    requestType: "class" | "vendor";
    recipient: "interface" | "device";
    request: number;
    value: number;
    index: number;
  }, data?: BufferSource): Promise<{ status: string }>;
  transferIn(endpointNumber: number, length: number): Promise<{ data?: DataView; status: string }>;
  transferOut(endpointNumber: number, data: BufferSource): Promise<{ status: string }>;
}

/** Classic CH341 baud registers, plus bit 7 so short packets are not held for 32 bytes. */
export function ch341BaudRegisters(baud: number): { value: number; index: number } {
  let factor = Math.floor(1532620800 / Math.max(1, baud));
  let divisor = 3;
  while (factor > 0xfff0 && divisor) {
    factor >>= 3;
    divisor -= 1;
  }
  if (factor > 0xfff0) throw new Error("That camera baud rate is out of range.");
  factor = 0x10000 - factor;
  return {
    value: ((factor & 0xff00) | divisor | 0x80) & 0xffff,
    index: factor & 0xff,
  };
}

export function cameraUsbLabel(device: { vendorId: number; productId: number; serialNumber?: string }): string {
  const vid = device.vendorId.toString(16).padStart(4, "0");
  const pid = device.productId.toString(16).padStart(4, "0");
  const serial = device.serialNumber ? ` ${device.serialNumber}` : "";
  if (isCameraUsbSerial(device) || device.vendorId === 0x0403) return `Camera USB ${vid}:${pid}${serial}, FTDI`;
  if (device.vendorId === 0x1a86) return `Camera USB ${vid}:${pid}${serial}, CH340-style bridge`;
  if (device.vendorId === 0x10c4) return `Camera USB ${vid}:${pid}${serial}, CP210x bridge`;
  return `Camera USB ${vid}:${pid}${serial}`;
}

export function isArmUsb(device: { vendorId: number; productId: number }): boolean {
  return device.vendorId === HUENIT_USB_VENDOR_ID && device.productId === HUENIT_USB_PRODUCT_ID;
}

export async function requestCameraUsbDevice(): Promise<UsbDevice> {
  if (!navigator.usb) throw new Error("USB camera on a phone needs the Android app or Chrome.");
  // The camera chip id is not confirmed, so the picker shows USB devices and the arm is rejected after the choice.
  const device = await navigator.usb.requestDevice({ acceptAllDevices: true }) as UsbDevice;
  if (isArmUsb(device) && !isCameraUsbSerial(device)) {
    throw new Error("That USB device is the arm. Use USB arm for the arm, and USB camera for the camera.");
  }
  return device;
}

export class CameraUsbPort implements BytePort {
  private closed = false;
  private inEndpoint = 1;
  private outEndpoint = 1;
  private reading = false;
  private claimed: number[] = [];

  constructor(
    private readonly device: UsbDevice,
    private baudRate: number,
  ) {}

  label(): string {
    return cameraUsbLabel(this.device);
  }

  async open(): Promise<void> {
    if (!this.device.opened) await this.device.open();
    if (!this.device.configuration) await this.device.selectConfiguration(1);
    const interfaces = this.device.configuration?.interfaces ?? [];
    const data = interfaces.find((iface) => iface.alternates.some((alt) => alt.interfaceClass === 10 || alt.interfaceClass === 0xff))
      ?? interfaces.find((iface) => iface.alternates.some((alt) => alt.endpoints.some((endpoint) => endpoint.type === "bulk")))
      ?? interfaces[0];
    if (!data) throw new Error("That USB device has no serial interface.");
    for (const iface of interfaces) {
      await this.device.claimInterface(iface.interfaceNumber);
      this.claimed.push(iface.interfaceNumber);
    }
    const endpoints = data.alternates[0]?.endpoints ?? [];
    const inbound = endpoints.find((endpoint) => endpoint.direction === "in" && endpoint.type === "bulk")
      ?? endpoints.find((endpoint) => endpoint.direction === "in");
    const outbound = endpoints.find((endpoint) => endpoint.direction === "out" && endpoint.type === "bulk")
      ?? endpoints.find((endpoint) => endpoint.direction === "out");
    if (!inbound || !outbound) throw new Error("That USB device has no serial endpoints.");
    this.inEndpoint = inbound.endpointNumber;
    this.outEndpoint = outbound.endpointNumber;
    if (this.device.vendorId === 0x1a86 && this.device.productId !== 0x55d4) await this.initCh340();
    else if (this.device.vendorId === 0x10c4) await this.initCp210x(data.interfaceNumber);
    else await this.initCdc(data.interfaceNumber);
  }

  async setBaud(baudRate: number): Promise<void> {
    this.baudRate = baudRate;
    if (this.device.vendorId === 0x1a86 && this.device.productId !== 0x55d4) await this.initCh340();
    else if (this.device.vendorId === 0x10c4) await this.initCp210x(this.claimed[0] ?? 0);
    else await this.initCdc(this.claimed[0] ?? 0);
  }

  async setSignals(signals: { dataTerminalReady?: boolean; requestToSend?: boolean }): Promise<void> {
    const dtr = signals.dataTerminalReady === true;
    const rts = signals.requestToSend === true;
    if (this.device.vendorId === 0x1a86 && this.device.productId !== 0x55d4) {
      // CH340 control lines are active low. DTR is bit 5, RTS is bit 6.
      const value = (~((dtr ? 0x20 : 0) | (rts ? 0x40 : 0))) & 0xffff;
      await this.device.controlTransferOut({ requestType: "vendor", recipient: "device", request: 0xa4, value, index: 0 });
      return;
    }
    if (this.device.vendorId === 0x10c4) {
      const value = (dtr ? 0x0001 : 0) | (rts ? 0x0002 : 0) | 0x0300;
      await this.device.controlTransferOut({
        requestType: "vendor",
        recipient: "interface",
        request: 0x07,
        value,
        index: this.claimed[0] ?? 0,
      });
      return;
    }
    await this.device.controlTransferOut({
      requestType: "class",
      recipient: "interface",
      request: 0x22,
      value: (dtr ? 1 : 0) | (rts ? 2 : 0),
      index: this.claimed[0] ?? 0,
    });
  }

  async start(onChunk: (chunk: Uint8Array) => void, onClose: (reason?: string) => void): Promise<void> {
    this.reading = true;
    void this.pump(onChunk, onClose);
  }

  async write(data: Uint8Array): Promise<void> {
    const result = await this.device.transferOut(this.outEndpoint, data as BufferSource);
    if (result.status !== "ok") throw new Error("Camera USB write failed.");
  }

  async close(): Promise<void> {
    this.closed = true;
    this.reading = false;
    for (const iface of this.claimed) {
      try {
        await this.device.releaseInterface(iface);
      } catch {
        // Already released.
      }
    }
    this.claimed = [];
    try {
      await this.device.close();
    } catch {
      // Already closed.
    }
  }

  private async initCdc(interfaceNumber: number): Promise<void> {
    const line = new Uint8Array(7);
    const view = new DataView(line.buffer);
    view.setUint32(0, this.baudRate, true);
    line[4] = 0;
    line[5] = 0;
    line[6] = 8;
    await this.device.controlTransferOut(
      { requestType: "class", recipient: "interface", request: 0x20, value: 0, index: interfaceNumber },
      line,
    );
    // Leave DTR and RTS off so opening the port does not reset the K210.
    await this.device.controlTransferOut({
      requestType: "class",
      recipient: "interface",
      request: 0x22,
      value: 0,
      index: interfaceNumber,
    });
  }

  private async initCp210x(interfaceNumber: number): Promise<void> {
    const vendor = async (request: number, value: number) => {
      await this.device.controlTransferOut({
        requestType: "vendor",
        recipient: "interface",
        request,
        value,
        index: interfaceNumber,
      });
    };
    await vendor(0x00, 0x0001);
    const baud = new Uint8Array(4);
    new DataView(baud.buffer).setUint32(0, this.baudRate, true);
    await this.device.controlTransferOut(
      { requestType: "vendor", recipient: "interface", request: 0x1e, value: 0, index: interfaceNumber },
      baud,
    );
    await vendor(0x03, 0x0800);
    await vendor(0x07, 0x0300);
  }

  private async initCh340(): Promise<void> {
    const vendor = async (request: number, value: number, index: number) => {
      await this.device.controlTransferOut({
        requestType: "vendor",
        recipient: "device",
        request,
        value,
        index,
      });
    };
    await vendor(0xa1, 0, 0);
    const baud = ch341BaudRegisters(this.baudRate);
    await vendor(0x9a, 0x1312, baud.value);
    await vendor(0x9a, 0x0f2c, baud.index);
    await vendor(0xa4, 0xff, 0);
  }

  private async pump(onChunk: (chunk: Uint8Array) => void, onClose: (reason?: string) => void): Promise<void> {
    while (this.reading && !this.closed) {
      try {
        const result = await this.device.transferIn(this.inEndpoint, 512);
        if (!result.data || result.data.byteLength === 0) continue;
        onChunk(new Uint8Array(result.data.buffer, result.data.byteOffset, result.data.byteLength));
      } catch (error) {
        if (this.closed) return;
        this.closed = true;
        onClose(error instanceof Error ? error.message : "Camera USB disconnected");
        return;
      }
    }
  }
}

async function openChosenCamera(device: UsbDevice, baudRate: number): Promise<{
  port: CameraUsbPort | FtdiPort;
  label: string;
  device: { vendorId: number; productId: number; serialNumber?: string };
}> {
  const port = device.vendorId === 0x0403
    ? new FtdiPort(device as FtdiUsbDevice, baudRate, false)
    : new CameraUsbPort(device, baudRate);
  if (device.opened) {
    try {
      await device.close();
    } catch {
      // A reset can leave a stale handle. Open it again below.
    }
  }
  await port.open();
  try {
    await port.setSignals({ dataTerminalReady: false, requestToSend: false });
  } catch {
    // Some bridges do not expose modem lines.
  }
  return { port, label: cameraUsbLabel(device), device };
}

/** Reopen a camera the phone already allowed. Does not show the USB picker. */
export async function openGrantedCameraUsbPort(baudRate: number): Promise<{
  port: CameraUsbPort | FtdiPort;
  label: string;
  device: { vendorId: number; productId: number; serialNumber?: string };
} | null> {
  if (!navigator.usb) return null;
  const devices = await navigator.usb.getDevices();
  const device = devices.find((item) => isCameraUsbSerial(item) || (item.vendorId === 0x0403 && !isArmUsb(item)));
  if (!device) return null;
  return openChosenCamera(device as UsbDevice, baudRate);
}

/** Open the HUENIT camera USB serial port at one baud. DTR and RTS stay off until a caller asks to reset. */
export async function openCameraUsbPort(baudRate: number): Promise<{
  port: CameraUsbPort | FtdiPort;
  label: string;
  device: { vendorId: number; productId: number; serialNumber?: string };
}> {
  const device = await requestCameraUsbDevice();
  return openChosenCamera(device, baudRate);
}

/** Holds the latest JPEG from the camera's own USB port. */
export class CameraUsbLink {
  private port: CameraUsbPort | FtdiPort | null = null;
  private assembler = new JpegAssembler();
  private latest: Uint8Array | null = null;

  async connect(): Promise<string> {
    const device = await requestCameraUsbDevice();
    // Community camera code treats the camera as FTDI with serial HUECAM. Leave DTR/RTS off so the K210 does not reset.
    const port = device.vendorId === 0x0403
      ? new FtdiPort(device as FtdiUsbDevice, CAMERA_USB_BAUD, false)
      : new CameraUsbPort(device, CAMERA_USB_BAUD);
    await port.open();
    this.port = port;
    this.assembler = new JpegAssembler();
    this.latest = null;
    await port.start((chunk) => {
      const frames = this.assembler.push(chunk);
      if (frames.length) this.latest = frames[frames.length - 1]!;
    }, () => {
      this.port = null;
    });
    return cameraUsbLabel(device);
  }

  latestFrame(): Uint8Array | null {
    return this.latest;
  }

  isOpen(): boolean {
    return this.port != null;
  }

  async close(): Promise<void> {
    await this.port?.close();
    this.port = null;
  }
}
