import type { BytePort } from "./bytes";
import { decodeAscii } from "./bytes";
import { cameraImageLines, cameraPayload } from "./camera-bridge";
import { mockCameraJpeg } from "./mock-jpeg";

export class MockArmPort implements BytePort {
  constructor(private readonly camera: "bridge" | "missing" | "silent" = "bridge") {}

  private onChunk: ((chunk: Uint8Array) => void) | null = null;
  private onClose: ((reason?: string) => void) | null = null;
  private closed = false;
  private x = 0.18;
  private y = 180.03;
  private z = -0.08;
  private absolute = true;
  private beat: ReturnType<typeof setInterval> | null = null;
  private beats = 0;
  readonly log: string[] = [];

  async start(onChunk: (chunk: Uint8Array) => void, onClose: (reason?: string) => void): Promise<void> {
    this.onChunk = onChunk;
    this.onClose = onClose;
    this.closed = false;
    if (this.camera === "bridge") {
      this.emit("CAMREADY\n");
      this.beat = setInterval(() => {
        this.beats += 1;
        this.emit(`CAMALIVE ${this.beats}\n`);
      }, 3000);
    }
  }

  private emit(text: string): void {
    if (this.closed) return;
    this.onChunk?.(new TextEncoder().encode(text));
  }

  async setSignals(): Promise<void> {}

  async write(data: Uint8Array): Promise<void> {
    if (this.closed) throw new Error("Mock arm is closed");
    const text = decodeAscii(data);
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line) continue;
      this.log.push(line);
      const reply = this.respond(line);
      const bytes = new TextEncoder().encode(reply);
      queueMicrotask(() => {
        if (!this.closed) this.onChunk?.(bytes);
      });
    }
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    if (this.beat) clearInterval(this.beat);
    this.beat = null;
    this.onClose?.("Mock arm closed");
  }

  private respond(line: string): string {
    const upper = line.toUpperCase();
    if (upper.startsWith("G90")) this.absolute = true;
    if (upper.startsWith("G91")) this.absolute = false;
    if (upper.startsWith("G0") || upper.startsWith("G1")) {
      const x = axis(line, "X");
      const y = axis(line, "Y");
      const z = axis(line, "Z");
      if (x !== null) this.x = this.absolute ? x : this.x + x;
      if (y !== null) this.y = this.absolute ? y : this.y + y;
      if (z !== null) this.z = this.absolute ? z : this.z + z;
    }
    if (/^M1008\s+A5\b/.test(upper)) {
      this.x = 0;
      this.y = 180;
      this.z = 0;
      return "ok\n";
    }
    if (upper.startsWith("M1008")) {
      return `COORD- X:${this.x.toFixed(2)} Y:${this.y.toFixed(2)} Z:${this.z.toFixed(2)}\nok\n`;
    }
    if (upper.startsWith("M122")) {
      return "M122 mock: TMC driver status is not a live FYSETC report\nok\n";
    }
    if (upper.startsWith("M914")) {
      return "Unknown command: M914\nok\n";
    }
    if (upper.startsWith("M906")) {
      return "XYZE driver current: 600\nok\n";
    }
    if (upper.startsWith("M114")) {
      return `X:${this.x.toFixed(2)} Y:${this.y.toFixed(2)} Z:${this.z.toFixed(2)}\n@ current_module: LASER\nok\n`;
    }
    if (upper.startsWith("M115")) return "FIRMWARE_NAME:Marlin HUENIT mock\nok\n";
    if (upper.includes("G28")) return "error: G28 blocked in mock\n";
    if (upper.startsWith("M118")) {
      if (this.camera === "silent") return "";
      const payload = cameraPayload(line);
      if (/^CAMPING\b/i.test(payload)) {
        if (this.camera === "missing") return "ok\n";
        const token = payload.split(/\s+/)[1] ?? "1";
        return `CAMPONG ${token}\nok\n`;
      }
      if (/^CAMSNAP\b/i.test(payload)) {
        if (this.camera === "missing") return "ok\n";
        return `ok\n${cameraImageLines(mockCameraJpeg()).join("\n")}\n`;
      }
      return "ok\n";
    }
    if (upper.startsWith("BAD")) return "Unknown command\n";
    return "ok\n";
  }
}

function axis(line: string, letter: string): number | null {
  const match = line.match(new RegExp(`${letter}\\s*(-?\\d*\\.?\\d+)`, "i"));
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isFinite(value) ? value : null;
}
