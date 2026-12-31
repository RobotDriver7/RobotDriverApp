import type { BytePort } from "./bytes";
import { fnv1a } from "./camera-repl";

/** In-memory camera REPL used by mock QA. It never talks to hardware. */
export class MockCameraPort implements BytePort {
  readonly files = new Map<string, string>();
  private onChunk: ((chunk: Uint8Array) => void) | null = null;
  private closed = false;
  private raw = false;
  private paste = false;
  private pasteHeader = "";
  private pending = "";
  private pasteWindow = 128;
  private pasteGot = 0;

  constructor(
    stockMain = "# stock camera stream\nprint('stock')\n",
    private readonly pasteSupported = true,
  ) {
    this.files.set("/flash/main.py", stockMain);
  }

  async start(onChunk: (chunk: Uint8Array) => void): Promise<void> {
    this.closed = false;
    this.raw = false;
    this.paste = false;
    this.pasteHeader = "";
    this.pending = "";
    this.onChunk = onChunk;
    this.emit("MicroPython v1.11 on 2020-01-01; Sipeed_M1 with kendryte-k210\r\n>>> ");
  }

  async write(data: Uint8Array): Promise<void> {
    if (this.closed) throw new Error("Mock camera is closed");
    for (const value of data) this.feed(String.fromCharCode(value));
  }

  async close(): Promise<void> {
    this.closed = true;
    this.onChunk = null;
  }

  private emit(text: string): void {
    const bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i) & 0xff;
    this.onChunk?.(bytes);
  }

  private feed(char: string): void {
    if (char === "\x03") {
      this.pending = "";
      this.raw = false;
      this.paste = false;
      this.pasteHeader = "";
      this.emit("\r\n>>> ");
      return;
    }
    if (char === "\x01" && !this.pasteHeader) {
      this.raw = true;
      this.paste = false;
      this.pending = "";
      this.emit("raw REPL; CTRL-B to exit\r\n>");
      return;
    }
    if (char === "\x02") {
      this.raw = false;
      this.paste = false;
      this.emit("\r\n>>> ");
      return;
    }
    if (this.raw && !this.paste && char === "\x05") {
      this.pasteHeader = "\x05";
      return;
    }
    if (this.pasteHeader) {
      this.pasteHeader += char;
      if (this.pasteHeader === "\x05A\x01") {
        this.pasteHeader = "";
        if (!this.pasteSupported) {
          this.emit("R\x00");
          return;
        }
        this.paste = true;
        this.pending = "";
        this.pasteGot = 0;
        this.emit(`R\x01${String.fromCharCode(this.pasteWindow & 0xff, this.pasteWindow >> 8)}\x01`);
      }
      return;
    }
    if (this.paste) {
      if (char === "\x04") {
        this.emit("\x04");
        const code = this.pending;
        this.pending = "";
        this.paste = false;
        const result = this.exec(code);
        this.emit(`OK${result.stdout}\x04${result.stderr}\x04>`);
        return;
      }
      this.pending += char;
      this.pasteGot += 1;
      if (this.pasteGot >= this.pasteWindow) {
        this.pasteGot = 0;
        this.emit("\x01");
      }
      return;
    }
    if (char === "\x04" && this.raw) {
      const code = this.pending;
      this.pending = "";
      const result = this.exec(code);
      this.emit(`OK${result.stdout}\x04${result.stderr}\x04>`);
      return;
    }
    if (this.raw) this.pending += char;
  }

  private exec(code: string): { stdout: string; stderr: string } {
    try {
      const open = code.match(/open\((['"])(\/flash\/[^'"]+)\1/);
      const path = open?.[2];
      if (path && /f\.write\(ubinascii\.unhexlify\('([0-9a-f]+)'\)\)/.test(code)) {
        const hex = code.match(/unhexlify\('([0-9a-f]+)'\)/)![1]!;
        let chunk = "";
        for (let i = 0; i < hex.length; i += 2) chunk += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16));
        this.files.set(path, (this.files.get(path) || "") + chunk);
        return { stdout: "", stderr: "" };
      }
      if (path && /open\([^)]+,\s*['"]wb['"]\)/.test(code)) {
        this.files.set(path, "");
        return { stdout: "", stderr: "" };
      }
      if (path && /print\(len\(d\)\)/.test(code) && /2166136261/.test(code)) {
        const data = this.files.get(path);
        if (data == null) return { stdout: "", stderr: "OSError: no file\n" };
        return { stdout: `${new TextEncoder().encode(data).length}\n${fnv1a(data)}\n`, stderr: "" };
      }
      if (path && /print\(len\(d\)\)/.test(code)) {
        const data = this.files.get(path);
        if (data == null) return { stdout: "", stderr: "OSError: no file\n" };
        return { stdout: `${new TextEncoder().encode(data).length}\n`, stderr: "" };
      }
      if (path && /hexlify/.test(code)) {
        const data = this.files.get(path);
        if (data == null) return { stdout: "", stderr: "OSError: no file\n" };
        const seek = Number(code.match(/seek\((\d+)\)/)?.[1] || 0);
        const take = Number(code.match(/read\((\d+)\)/)?.[1] || 64);
        const slice = data.slice(seek, seek + take);
        const hex = [...slice].map((item) => item.charCodeAt(0).toString(16).padStart(2, "0")).join("");
        return { stdout: `${hex}\n`, stderr: "" };
      }
      if (/open\('\/flash\/bridge\.py'\)/.test(code) || /BRIDGE_VERSION/.test(code)) {
        const bridge = this.files.get("/flash/bridge.py") || "";
        const version = bridge.match(/BRIDGE_VERSION\s*=\s*(\d+)/)?.[1];
        if (!version) return { stdout: "", stderr: "OSError: no bridge\n" };
        return { stdout: `${version}\n`, stderr: "" };
      }
      if (/machine\.reset|soft.?reset/i.test(code)) {
        return { stdout: "", stderr: "" };
      }
      return { stdout: "", stderr: "" };
    } catch (error) {
      return { stdout: "", stderr: `${error instanceof Error ? error.message : "error"}\n` };
    }
  }
}
