import type { BytePort } from "./bytes";
import { fnv1a } from "./camera-repl";
import { mockCameraJpeg } from "./mock-jpeg";

/** In-memory camera REPL used by mock QA. It never talks to hardware. */
export class MockCameraPort implements BytePort {
  readonly files = new Map<string, string>();
  /** Mock replies immediately, so raw writes do not need the hardware gap. */
  readonly paceMs = 0;
  private onChunk: ((chunk: Uint8Array) => void) | null = null;
  private closed = false;
  private raw = false;
  private paste = false;
  private pasteHeader = "";
  private pending = "";
  private pasteWindow = 128;
  private pasteGot = 0;
  private rtsHigh = false;
  /** Opening one of these file names returns ENOENT. */
  rejectWriteNames: string[] = [];
  /** Appends stop once the file already has this many bytes. The decoded chunk still reports success. */
  appendLimit: number | null = null;
  /** Setup can find the camera already sitting at the raw `>` prompt. */
  startRaw = false;

  private readonly roots = new Set<string>(["/"]);

  constructor(
    stockMain = "# stock camera stream\nprint('stock')\n",
    private readonly pasteSupported = true,
    root: "/" | "/flash" | "/sd" = "/flash",
  ) {
    this.roots.add(root);
    if (root === "/flash") this.roots.add("/sd");
    const main = root === "/" ? "/main.py" : `${root}/main.py`;
    const boot = root === "/" ? "/boot.py" : `${root}/boot.py`;
    this.files.set(main, stockMain);
    this.files.set(boot, "# mock boot\n");
    if (root === "/flash" || root === "/") {
      const led = root === "/" ? "/led.py" : "/flash/led.py";
      this.files.set(led, "# CanMV led.py\n# modules.ws2812(8, 50)\ndef init():\n    pass\ndef setColor(i, r, g, b):\n    pass\ndef set_color(i, r, g, b):\n    pass\ndef show():\n    pass\n");
    }
  }

  private listDir(path: string): string[] | null {
    if (path !== "/" && !this.roots.has(path) && ![...this.files.keys()].some((name) => name.startsWith(`${path}/`))) return null;
    if (path === "/") {
      const names = new Set<string>();
      for (const root of this.roots) if (root !== "/") names.add(root.slice(1));
      for (const file of this.files.keys()) {
        const rest = file.startsWith("/") ? file.slice(1) : file;
        if (rest && !rest.includes("/")) names.add(rest);
      }
      return [...names];
    }
    const prefix = `${path}/`;
    return [...this.files.keys()]
      .filter((name) => name.startsWith(prefix))
      .map((name) => name.slice(prefix.length))
      .filter((name) => name && !name.includes("/"));
  }

  isOpen(): boolean {
    return !this.closed;
  }

  async start(onChunk: (chunk: Uint8Array) => void): Promise<void> {
    this.closed = false;
    this.raw = this.startRaw;
    this.paste = false;
    this.pasteHeader = "";
    this.pending = "";
    this.onChunk = onChunk;
    if (this.startRaw) this.emit("raw REPL; CTRL-B to exit\r\n>");
    else this.emit("MicroPython v1.11 on 2020-01-01; Sipeed_M1 with kendryte-k210\r\n>>> ");
  }

  private enoent(): { stdout: string; stderr: string } {
    return { stdout: "", stderr: "Traceback (most recent call last):\n  File \"<stdin>\", line 1, in <module>\nOSError: [Errno 2] ENOENT\n" };
  }

  private parentMissing(path: string): boolean {
    const cut = path.lastIndexOf("/");
    const dir = cut <= 0 ? "/" : path.slice(0, cut);
    return this.listDir(dir) == null;
  }

  async write(data: Uint8Array): Promise<void> {
    if (this.closed) throw new Error("Mock camera is closed");
    for (const value of data) this.feed(String.fromCharCode(value));
  }

  async close(): Promise<void> {
    this.closed = true;
    this.onChunk = null;
  }

  async setBaud(_baudRate: number): Promise<void> {
    // The mock answers at every installer baud.
  }

  async setSignals(signals: { dataTerminalReady?: boolean; requestToSend?: boolean }): Promise<void> {
    const rts = signals.requestToSend === true;
    if (rts && !signals.dataTerminalReady) {
      this.emit("[mock reset]\r\n");
    }
    if (this.rtsHigh && !rts && !signals.dataTerminalReady) {
      this.emit("MicroPython v1.11 on 2020-01-01; Sipeed_M1 with kendryte-k210\r\n>>> ");
    }
    if (signals.dataTerminalReady && !rts) {
      this.emit("MicroPython v1.11 on 2020-01-01; Sipeed_M1 with kendryte-k210\r\n>>> ");
    }
    this.rtsHigh = rts;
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
    else if (char === "\r" || char === "\n") {
      const line = this.pending.trim();
      this.pending = "";
      if (line) this.emit(`${line}\r\n>>> `);
      else this.emit("\r\n>>> ");
    } else if (!this.raw) this.pending += char;
  }

  private exec(code: string): { stdout: string; stderr: string } {
    try {
      const open = code.match(/open\((['"])(\/[^'"]+)\1/);
      const path = open?.[2];
      if (/sys\.version/.test(code) || /os\.uname/.test(code)) {
        return { stdout: "3.4.0; MicroPython v1.11 on 2020-01-01\n(sysname='MaixPy', nodename='MaixPy', release='0.5.0', version='v0.5.0 on 2020-01-01', machine='Sipeed_M1 with kendryte-k210')\n", stderr: "" };
      }
      if (/os\.listdir/.test(code) && /\/flash/.test(code) && /\/sd/.test(code) && /try:/.test(code)) {
        const lines = ["/", "/flash", "/sd"].map((path) => {
          const names = this.listDir(path);
          return names ? `${path}|${names.join(",")}` : `${path}|ERR [Errno 2] ENOENT`;
        });
        return { stdout: `${lines.join("\n")}\n`, stderr: "" };
      }
      const listed = code.match(/os\.listdir\((['"])(\/[^'"]*)\1\)/);
      if (listed?.[2]) {
        const names = this.listDir(listed[2]);
        if (!names && /print\('missing'\)/.test(code)) return { stdout: "missing\n", stderr: "" };
        if (!names) return { stdout: "", stderr: "OSError: [Errno 2] ENOENT\n" };
        if (/print\('dir'/.test(code)) return { stdout: `dir ${names.length}\n`, stderr: "" };
        if (/\|'\.join\(os\.listdir/.test(code) || /join\(os\.listdir/.test(code)) {
          return { stdout: `${names.join("|")}\n`, stderr: "" };
        }
        return { stdout: `${JSON.stringify(names).replace(/"/g, "'")}\n`, stderr: "" };
      }
      if (path && /a2b_base64\('([A-Za-z0-9+/=]+)'\)/.test(code)) {
        const encoded = code.match(/a2b_base64\('([A-Za-z0-9+/=]+)'\)/)![1]!;
        const chunk = atob(encoded);
        const current = this.files.get(path) || "";
        const currentSize = new TextEncoder().encode(current).length;
        if (this.appendLimit == null || currentSize < this.appendLimit) {
          this.files.set(path, current + chunk);
        }
        if (/print\(len\(d\)\)/.test(code)) {
          const bytes = Uint8Array.from(chunk, (item) => item.charCodeAt(0));
          let hash = 0x811c9dc5;
          for (const value of bytes) {
            hash ^= value;
            hash = Math.imul(hash, 0x01000193);
          }
          const fileSize = new TextEncoder().encode(this.files.get(path) || "").length;
          const sizeLine = /f\.tell\(\)/.test(code) ? `${fileSize}\n` : "";
          return { stdout: `${bytes.length}\n${sizeLine}${(hash >>> 0).toString(16).padStart(8, "0")}\n`, stderr: "" };
        }
        return { stdout: "", stderr: "" };
      }
      if (path && /f\.write\(ubinascii\.unhexlify\('([0-9a-f]+)'\)\)/.test(code)) {
        const hex = code.match(/unhexlify\('([0-9a-f]+)'\)/)![1]!;
        let chunk = "";
        for (let i = 0; i < hex.length; i += 2) chunk += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16));
        this.files.set(path, (this.files.get(path) || "") + chunk);
        return { stdout: "", stderr: "" };
      }
      if (path && /open\([^)]+,\s*['"]wb['"]\)/.test(code)) {
        const base = path.split("/").pop() || "";
        if (this.parentMissing(path) || this.rejectWriteNames.includes(base)) return this.enoent();
        this.files.set(path, "");
        return { stdout: "", stderr: "" };
      }
      if (/os\.mkdir\(/.test(code)) {
        const made = code.match(/os\.mkdir\((['"])(\/[^'"]+)\1\)/)?.[2];
        if (made) this.roots.add(made);
        return { stdout: "", stderr: "" };
      }
      if (path && (/hexlify/.test(code) || /b2a_base64/.test(code))) {
        const data = this.files.get(path);
        if (data == null) return { stdout: "", stderr: "OSError: [Errno 2] ENOENT\n" };
        const seek = Number(code.match(/seek\((\d+)\)/)?.[1] || 0);
        const take = Number(code.match(/read\((\d+)\)/)?.[1] || 64);
        const bytes = new TextEncoder().encode(data).slice(seek, seek + take);
        if (/b2a_base64/.test(code)) {
          let binary = "";
          for (const value of bytes) binary += String.fromCharCode(value);
          return { stdout: `${btoa(binary)}\n${bytes.length}\n`, stderr: "" };
        }
        const hex = [...bytes].map((item) => item.toString(16).padStart(2, "0")).join("");
        return { stdout: `${hex}\n`, stderr: "" };
      }
      if (path && /2166136261/.test(code) && /f\.read\(/.test(code)) {
        const data = this.files.get(path);
        if (data == null) return { stdout: "", stderr: "OSError: [Errno 2] ENOENT\n" };
        return { stdout: `${new TextEncoder().encode(data).length}\n${fnv1a(data)}\n`, stderr: "" };
      }
      if (path && /f\.tell\(\)/.test(code) && !/a2b_base64/.test(code)) {
        const data = this.files.get(path);
        if (data == null) return { stdout: "", stderr: "OSError: [Errno 2] ENOENT\n" };
        return { stdout: `${new TextEncoder().encode(data).length}\n`, stderr: "" };
      }
      if (path && /print\(len\(d\)\)/.test(code)) {
        const data = this.files.get(path);
        if (data == null) return { stdout: "", stderr: "OSError: [Errno 2] ENOENT\n" };
        return { stdout: `${new TextEncoder().encode(data).length}\n`, stderr: "" };
      }
      if (/BRIDGE_VERSION/.test(code) && /split\(/.test(code) && !/os\.rename|os\.remove|os\.listdir|a2b_base64|b2a_base64/.test(code)) {
        const bridgePath = [...this.files.keys()].find((name) => name.endsWith("/bridge.py") || name === "/bridge.py");
        const bridge = (bridgePath && this.files.get(bridgePath)) || "";
        const version = bridge.match(/BRIDGE_VERSION\s*=\s*(\d+)/)?.[1];
        if (!version) return { stdout: "", stderr: "OSError: [Errno 2] ENOENT\n" };
        return { stdout: `${version}\n`, stderr: "" };
      }
      if (/os\.sync\(/.test(code)) {
        return { stdout: "synced\n", stderr: "" };
      }
      if (/os\.rename\(/.test(code)) {
        const moved = code.match(/os\.rename\((['"])(\/[^'"]+)\1,\s*(['"])(\/[^'"]+)\3\)/);
        const from = moved?.[2];
        const to = moved?.[4];
        const dest = (to || "").split("/").pop() || "";
        const restoring = (from || "").endsWith(".rdprev");
        if (dest && this.rejectWriteNames.includes(dest) && !restoring) return this.enoent();
        if (from && !this.files.has(from) && !/except Exception/.test(code)) return this.enoent();
        if (from && to && this.files.has(from)) {
          this.files.set(to, this.files.get(from) || "");
          this.files.delete(from);
        }
        return { stdout: /print\('renamed'\)/.test(code) ? "renamed\n" : "", stderr: "" };
      }
      if (/os\.remove\(/.test(code)) {
        const removed = code.match(/os\.remove\((['"])(\/[^'"]+)\1\)/)?.[2];
        if (removed && !this.files.has(removed) && !/except Exception/.test(code)) return this.enoent();
        if (removed) this.files.delete(removed);
        return { stdout: /print\('removed'\)/.test(code) ? "removed\n" : "", stderr: "" };
      }
      if (/machine\.reset|soft.?reset/i.test(code)) {
        return { stdout: "", stderr: "" };
      }
      if (/sensor\.snapshot/.test(code) && /b2a_base64/.test(code)) {
        const jpeg = mockCameraJpeg();
        let binary = "";
        for (const value of jpeg) binary += String.fromCharCode(value);
        const encoded = btoa(binary);
        const lines = [`SNAP ${jpeg.length}`];
        for (let offset = 0; offset < encoded.length; offset += 76) lines.push(encoded.slice(offset, offset + 76));
        lines.push("END");
        return { stdout: `${lines.join("\n")}\n`, stderr: "" };
      }
      if (/exec\(/.test(code) && /main\.py/.test(code)) {
        return { stdout: "", stderr: "" };
      }
      if (/rd_auto_pending/.test(code)) {
        const pending = [...this.files.keys()].some((name) => name.endsWith("rd_auto_pending"));
        return { stdout: pending ? "pending\n" : "clear\n", stderr: "" };
      }
      return { stdout: "", stderr: "" };
    } catch (error) {
      return { stdout: "", stderr: `${error instanceof Error ? error.message : "error"}\n` };
    }
  }
}
