import type { BytePort } from "./bytes";

export const CAMERA_REPL_BAUD = 115200;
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

export class RawRepl {
  private buffer = "";
  paste: "unknown" | "yes" | "no" = "unknown";

  constructor(private readonly port: BytePort) {}

  feed(chunk: Uint8Array): void {
    this.buffer += latin1(chunk);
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

export async function enterRaw(repl: RawRepl): Promise<"paste" | "raw"> {
  await repl.write("\r\x03\x03");
  await sleep(180);
  repl.take();
  await repl.write("\x01");
  await repl.waitFor("raw REPL", 5000);
  repl.take();
  return "raw";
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
