import type { BytePort } from "./bytes";
import { HUENIT_USB_PRODUCT_ID, HUENIT_USB_VENDOR_ID } from "./protocol";

export function serialSupported(): boolean {
  return typeof navigator !== "undefined" && !!navigator.serial;
}

export async function requestArmPort(showAll: boolean): Promise<SerialPort> {
  if (!navigator.serial) throw new Error("Web Serial is not available in this browser.");
  if (showAll) return navigator.serial.requestPort();
  try {
    return await navigator.serial.requestPort({
      filters: [{ usbVendorId: HUENIT_USB_VENDOR_ID, usbProductId: HUENIT_USB_PRODUCT_ID }],
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "NotFoundError") throw error;
    return navigator.serial.requestPort();
  }
}

export async function previouslyGrantedPorts(): Promise<SerialPort[]> {
  if (!navigator.serial) return [];
  return navigator.serial.getPorts();
}

export class WebSerialPort implements BytePort {
  private reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  private closed = false;
  private onChunk: ((chunk: Uint8Array) => void) | null = null;
  private onClose: ((reason?: string) => void) | null = null;

  constructor(
    private readonly port: SerialPort,
    private baudRate: number,
  ) {}

  async open(): Promise<void> {
    await this.port.open({
      baudRate: this.baudRate,
      dataBits: 8,
      stopBits: 1,
      parity: "none",
      flowControl: "none",
      bufferSize: 8192,
    });
  }

  async setSignals(signals: { dataTerminalReady?: boolean; requestToSend?: boolean }): Promise<void> {
    await this.port.setSignals(signals);
  }

  async setBaud(baudRate: number): Promise<void> {
    this.baudRate = baudRate;
    try {
      await this.reader?.cancel();
    } catch {
      // The reader may already be idle.
    }
    this.reader = null;
    try {
      await this.port.close();
    } catch {
      // Reopen below.
    }
    this.closed = false;
    await this.open();
    if (this.onChunk) await this.start(this.onChunk, this.onClose ?? (() => undefined));
  }

  async start(onChunk: (chunk: Uint8Array) => void, onClose: (reason?: string) => void): Promise<void> {
    this.onChunk = onChunk;
    this.onClose = onClose;
    const readable = this.port.readable;
    if (!readable) throw new Error("Serial port is not readable.");
    this.reader = readable.getReader();
    void this.pump(onChunk, onClose);
  }

  private async pump(
    onChunk: (chunk: Uint8Array) => void,
    onClose: (reason?: string) => void,
  ): Promise<void> {
    try {
      while (this.reader && !this.closed) {
        const { value, done } = await this.reader.read();
        if (done) break;
        if (value) onChunk(value);
      }
      if (!this.closed) onClose("Serial port closed");
    } catch (error) {
      if (!this.closed) onClose(error instanceof Error ? error.message : "Serial read failed");
    }
  }

  async write(data: Uint8Array): Promise<void> {
    const writable = this.port.writable;
    if (!writable) throw new Error("Serial port is not writable.");
    const writer = writable.getWriter();
    try {
      await writer.write(data);
    } finally {
      writer.releaseLock();
    }
  }

  async close(): Promise<void> {
    this.closed = true;
    try {
      await this.reader?.cancel();
    } catch {
      // Already closed.
    }
    try {
      this.reader?.releaseLock();
    } catch {
      // Reader may already be released.
    }
    this.reader = null;
    try {
      await this.port.close();
    } catch {
      // Port may already be gone.
    }
  }
}
