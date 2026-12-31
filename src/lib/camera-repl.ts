import type { BytePort } from "./bytes";

export const CAMERA_REPL_BAUD = 115200;
export const CAMERA_REPL_BAUDS = [115200, 1_500_000, 921600] as const;
export const CAMERA_BACKUP_KEY = "huenit-camera-main-backup";

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** FNV-1a 32-bit hash, easy to recompute on the camera. */
export function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  const bytes = new TextEncoder().encode(text);
  for (const value of bytes) {
    hash ^= value;
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

export function cameraFileHashScript(path: string): string {
  return [
    `f=open(${JSON.stringify(path)},'rb')`,
    "d=f.read()",
    "f.close()",
    "n=2166136261",
    "for b in d:",
    "    n^=b",
    "    n=(n*16777619)&0xffffffff",
    "print(len(d))",
    "print('%08x'%n)",
  ].join("\n");
}

function latin1(bytes: Uint8Array): string {
  let out = "";
  for (const value of bytes) out += String.fromCharCode(value);
  return out;
}

export class ReplEnterError extends Error {
  constructor(message: string, readonly dump: string) {
    super(message);
    this.name = "ReplEnterError";
  }
}

export function formatReplCapture(bytes: Uint8Array, bauds: readonly number[]): string {
  const slice = bytes.subarray(0, 2048);
  const hex = [...slice].map((value) => value.toString(16).padStart(2, "0")).join(" ");
  let text = "";
  for (const value of slice) text += value >= 32 && value < 127 ? String.fromCharCode(value) : ".";
  return [
    `Baud tried: ${bauds.join(", ") || "none"}`,
    `Bytes received: ${bytes.length}`,
    `Hex: ${hex || "(none)"}`,
    `Text: ${text || "(none)"}`,
    "The stock camera firmware may not expose a MicroPython REPL. Backup stays blocked until raw REPL answers.",
  ].join("\n");
}

export class RawRepl {
  private buffer = "";
  private raw: number[] = [];
  paste: "unknown" | "yes" | "no" = "unknown";

  constructor(private readonly port: BytePort) {}

  feed(chunk: Uint8Array): void {
    this.buffer += latin1(chunk);
    for (const value of chunk) {
      if (this.raw.length < 8192) this.raw.push(value);
    }
  }

  rawBytes(): Uint8Array {
    return Uint8Array.from(this.raw);
  }

  clear(): void {
    this.buffer = "";
  }

  async write(text: string): Promise<void> {
    const bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i) & 0xff;
    await this.port.write(bytes);
  }

  async writeBytes(data: Uint8Array): Promise<void> {
    await this.port.write(data);
  }

  async waitFor(marker: string, timeoutMs: number): Promise<string> {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (this.buffer.includes(marker)) return this.buffer;
      await sleep(12);
    }
    throw new Error(`Camera did not answer ${JSON.stringify(marker)}.`);
  }

  async waitBytes(count: number, timeoutMs: number): Promise<string> {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (this.buffer.length >= count) return this.buffer.slice(0, count);
      await sleep(12);
    }
    throw new Error("Camera did not answer the paste handshake.");
  }

  peek(): string {
    return this.buffer;
  }

  take(count = this.buffer.length): string {
    const text = this.buffer.slice(0, count);
    this.buffer = this.buffer.slice(count);
    return text;
  }
}

async function waitForPromptOrOutput(repl: RawRepl, timeoutMs: number): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const seen = repl.peek();
    if (seen.includes(">>>") || seen.includes("raw REPL") || seen.trim().length > 0) return;
    await sleep(20);
  }
}

/**
 * Stock HUECAM UI is slow to interrupt. Control Center waits about 1 s between
 * Ctrl-C and Ctrl-B, then enters raw REPL with Ctrl-A.
 */
async function interruptMain(repl: RawRepl, fast: boolean): Promise<void> {
  const gaps = fast ? [20, 30] : [1000, 1500];
  const afterBreak = fast ? 20 : 1000;
  for (const gap of gaps) {
    await repl.write("\x03");
    await sleep(gap);
    await repl.write("\x02");
    await sleep(afterBreak);
  }
  await repl.write("\x03");
  await sleep(fast ? 20 : 400);
}

async function tryRawBanner(repl: RawRepl, fast: boolean, timeoutMs: number): Promise<boolean> {
  repl.clear();
  await interruptMain(repl, fast);
  await waitForPromptOrOutput(repl, fast ? 80 : 1500);
  await repl.write("\x01");
  try {
    await repl.waitFor("raw REPL", timeoutMs);
    repl.take();
    return true;
  } catch {
    return false;
  }
}

/** RTS pulse used by HUECAM tools. DTR stays off, and both lines are released afterward. */
export async function pulseCameraReset(port: BytePort, fast = false): Promise<void> {
  if (!port.setSignals) return;
  await port.setSignals({ dataTerminalReady: false, requestToSend: true });
  await sleep(fast ? 20 : 200);
  await port.setSignals({ dataTerminalReady: false, requestToSend: false });
}

export interface RawEnterOptions {
  bauds?: readonly number[];
  setBaud?: (baud: number) => Promise<void>;
  reset?: () => Promise<void>;
  log?: (line: string) => void;
  /** Short delays for the mock camera and unit tests. */
  fast?: boolean;
}

/** Interrupt a running K210/MaixPy main.py and enter raw REPL. Backup must not continue without this. */
export async function enterRaw(repl: RawRepl, options: RawEnterOptions = {}): Promise<"paste" | "raw"> {
  const bauds = options.bauds ?? CAMERA_REPL_BAUDS;
  const fast = options.fast === true;
  const tried: number[] = [];
  const log = options.log ?? (() => undefined);
  const bannerWait = fast ? 400 : 3000;
  for (const baud of bauds) {
    tried.push(baud);
    if (options.setBaud) {
      try {
        await options.setBaud(baud);
        log(`camera REPL baud ${baud}, 8N1, latency timer set`);
      } catch (error) {
        log(`camera REPL baud ${baud} failed: ${error instanceof Error ? error.message : "set baud failed"}`);
        continue;
      }
    }
    for (let attempt = 0; attempt < 3; attempt++) {
      log(`camera REPL interrupt baud ${baud} attempt ${attempt + 1}`);
      if (await tryRawBanner(repl, fast, bannerWait + attempt * (fast ? 40 : 400))) {
        log(`camera raw REPL ready at ${baud}`);
        return "raw";
      }
      await sleep((fast ? 30 : 300) * (attempt + 1));
    }
    if (options.reset) {
      log(`camera REPL RTS reset at ${baud}, then DTR and RTS off`);
      try {
        await options.reset();
      } catch (error) {
        log(`camera reset failed: ${error instanceof Error ? error.message : "reset failed"}`);
      }
      await waitForPromptOrOutput(repl, fast ? 40 : 8000);
      for (let attempt = 0; attempt < 3; attempt++) {
        log(`camera REPL interrupt after reset baud ${baud} attempt ${attempt + 1}`);
        if (await tryRawBanner(repl, fast, bannerWait)) {
          log(`camera raw REPL ready at ${baud} after reset`);
          return "raw";
        }
        await sleep((fast ? 30 : 400) * (attempt + 1));
      }
    }
  }
  const dump = formatReplCapture(repl.rawBytes(), tried);
  log(`camera raw REPL failed\n${dump}`);
  throw new ReplEnterError(`Camera did not answer "raw REPL".\n${dump}`, dump);
}

async function recoverRaw(repl: RawRepl): Promise<void> {
  repl.paste = "no";
  await repl.write("\x03\x03");
  await sleep(120);
  repl.take();
  await repl.write("\x01");
  await repl.waitFor("raw REPL", 4000);
  repl.take();
}

async function pasteWrite(repl: RawRepl, code: string): Promise<void> {
  await repl.write("\x05A\x01");
  const start = Date.now();
  let header = "";
  while (Date.now() - start < 900) {
    header = repl.peek();
    if (header.startsWith("R\x01") || header.startsWith("R\x00") || header.startsWith("ra")) break;
    await sleep(12);
  }
  if (header.startsWith("R\x00")) {
    repl.take(2);
    repl.paste = "no";
    await rawWrite(repl, code);
    return;
  }
  if (header.startsWith("ra")) {
    const rest = "w REPL; CTRL-B to exit\r\n>";
    await repl.waitFor(rest, 800).catch(() => undefined);
    const seen = repl.peek();
    const index = seen.indexOf(rest);
    if (index >= 0) repl.take(index + rest.length);
    else repl.take();
    repl.paste = "no";
    await rawWrite(repl, code);
    return;
  }
  if (!header.startsWith("R\x01")) {
    await recoverRaw(repl);
    await rawWrite(repl, code);
    return;
  }
  repl.take(2);
  const sizeBytes = await repl.waitBytes(2, 1500);
  repl.take(2);
  const windowSize = sizeBytes.charCodeAt(0) | (sizeBytes.charCodeAt(1) << 8);
  if (!windowSize) throw new Error("Camera paste window was empty.");
  repl.paste = "yes";
  const bytes = new TextEncoder().encode(code);
  let offset = 0;
  let remain = windowSize;
  while (offset < bytes.length) {
    while (remain === 0 || repl.peek().length) {
      const token = (await repl.waitBytes(1, 4000)).charCodeAt(0);
      repl.take(1);
      if (token === 0x01) remain += windowSize;
      else if (token === 0x04) {
        await repl.write("\x04");
        throw new Error("Camera stopped the paste transfer.");
      } else {
        throw new Error("Camera sent an unexpected paste byte.");
      }
    }
    const chunk = bytes.subarray(offset, offset + remain);
    await repl.writeBytes(chunk);
    remain -= chunk.length;
    offset += chunk.length;
  }
  await repl.write("\x04");
  await repl.waitFor("\x04", 8000);
  const ack = repl.peek();
  const end = ack.indexOf("\x04");
  repl.take(end + 1);
}

async function rawWrite(repl: RawRepl, code: string): Promise<void> {
  const bytes = new TextEncoder().encode(code);
  for (let i = 0; i < bytes.length; i += 48) {
    await repl.writeBytes(bytes.subarray(i, i + 48));
    await sleep(4);
  }
  await repl.write("\x04");
}

export async function execRaw(repl: RawRepl, code: string, timeoutMs = 8000, paste = true): Promise<string> {
  if (paste && repl.paste !== "no") await pasteWrite(repl, code);
  else await rawWrite(repl, code);
  const reply = await repl.waitFor("\x04>", timeoutMs);
  repl.take();
  if (!reply.includes("OK")) {
    throw new Error(reply.slice(0, 180) || "Camera raw mode failed.");
  }
  const body = reply.replace(/^[\s\S]*OK/, "");
  const [stdout, rest] = body.split("\x04");
  const stderr = (rest ?? "").split("\x04")[0] ?? "";
  if (stderr.trim()) throw new Error(stderr.trim());
  return stdout ?? "";
}

export async function readCameraFile(repl: RawRepl, path: string, paste = true): Promise<string> {
  const sizeText = (await execRaw(repl, `f=open(${JSON.stringify(path)},'rb')\nd=f.read()\nf.close()\nprint(len(d))`, 8000, paste)).trim();
  const size = Number(sizeText.split(/\s+/).pop());
  if (!Number.isFinite(size) || size < 0) throw new Error(`Could not read ${path}.`);
  if (size === 0) return "";
  const bytes: number[] = [];
  for (let offset = 0; offset < size; offset += 64) {
    const chunk = await execRaw(
      repl,
      `import ubinascii\nf=open(${JSON.stringify(path)},'rb')\nf.seek(${offset})\nprint(ubinascii.hexlify(f.read(64)).decode())\nf.close()`,
      8000,
      paste,
    );
    const hex = chunk.trim().replace(/[^0-9a-f]/gi, "");
    for (let i = 0; i + 1 < hex.length; i += 2) bytes.push(parseInt(hex.slice(i, i + 2), 16));
  }
  return new TextDecoder().decode(Uint8Array.from(bytes));
}

export async function writeCameraFile(repl: RawRepl, path: string, source: string, paste = true): Promise<void> {
  await execRaw(repl, `f=open(${JSON.stringify(path)},'wb')\nf.close()`, 8000, paste);
  const bytes = new TextEncoder().encode(source);
  for (let i = 0; i < bytes.length; i += 48) {
    const slice = bytes.subarray(i, i + 48);
    const hex = [...slice].map((value) => value.toString(16).padStart(2, "0")).join("");
    await execRaw(
      repl,
      `import ubinascii\nf=open(${JSON.stringify(path)},'ab')\nf.write(ubinascii.unhexlify('${hex}'))\nf.close()`,
      8000,
      paste,
    );
  }
}

export async function verifyCameraFile(
  repl: RawRepl,
  path: string,
  source: string,
  paste = true,
): Promise<{ size: number; hash: string }> {
  const reply = await execRaw(repl, cameraFileHashScript(path), 12000, paste);
  const lines = reply.trim().split(/\s+/);
  const size = Number(lines[0]);
  const hash = (lines[1] || "").toLowerCase();
  const expectedSize = new TextEncoder().encode(source).length;
  const expectedHash = fnv1a(source);
  if (size !== expectedSize || hash !== expectedHash) {
    throw new Error(`${path} did not match after writing. Size ${size}, hash ${hash || "missing"}.`);
  }
  return { size, hash };
}

export function downloadText(filename: string, text: string): void {
  const blob = new Blob([text], { type: "text/plain" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function rememberCameraBackup(text: string): void {
  localStorage.setItem(CAMERA_BACKUP_KEY, text);
}

export function rememberedCameraBackup(): string {
  return localStorage.getItem(CAMERA_BACKUP_KEY) || "";
}
