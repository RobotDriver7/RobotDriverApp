import { JpegAssembler } from "./jpeg";
import { WebSerialPort } from "./web-serial";

/** Advanced fallback: camera's own USB serial, used only when the arm link yields no frame. */
export class CameraSerialLink {
  private port: WebSerialPort | null = null;
  private assembler = new JpegAssembler();
  private latest: Uint8Array | null = null;

  async connect(baudRate: number): Promise<void> {
    if (!navigator.serial) throw new Error("Web Serial is not available.");
    const serialPort = await navigator.serial.requestPort();
    const port = new WebSerialPort(serialPort, baudRate);
    await port.open();
    try {
      await port.setSignals({ dataTerminalReady: false, requestToSend: false });
    } catch {
      // Some hosts do not expose modem lines.
    }
    this.port = port;
    this.assembler = new JpegAssembler();
    await port.start((chunk) => {
      const frames = this.assembler.push(chunk);
      if (frames.length) this.latest = frames[frames.length - 1]!;
    }, () => {
      this.port = null;
    });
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
