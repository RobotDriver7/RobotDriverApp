import type { BytePort } from "./bytes";

export const CAMERA_REPL_BAUD = 115200;
export const CAMERA_REPL_BAUDS = [115200, 1_500_000, 921600] as const;
export const CAMERA_FILE_TIMEOUT_MS = 15000;
export const CAMERA_LIST_TIMEOUT_MS = 12000;
export const CAMERA_RESET_WAIT_MS = 4000;
export const CAMERA_CHUNK_BYTES = 96;
export const CAMERA_BACKUP_KEY = "huenit-camera-main-backup";
export const CAMERA_BACKUP_ROOT_KEY = "huenit-camera-backup-root";
export const CAMERA_ROOTS = ["/", "/flash", "/sd"] as const;

export interface CameraListing {
  path: string;
  ok: boolean;
  names: string[];
  error: string;
}

/** List '/', '/flash', and '/sd'. A missing root prints ERR and does not stop the others. */
export function cameraListScript(): string {
  return [
    "import os",
    "for p in ('/', '/flash', '/sd'):",
    "    try:",
    "        print(p + '|' + ','.join(os.listdir(p)))",
    "    except Exception as e:",
    "        print(p + '|ERR ' + str(e))",
  ].join("\n");
}

export function parseCameraListings(text: string): CameraListing[] {
  const found = new Map<string, CameraListing>();
  for (const line of text.split(/\r?\n/)) {
    const split = line.indexOf("|");
    if (split < 0) continue;
    const path = line.slice(0, split).trim();
    if (!CAMERA_ROOTS.includes(path as (typeof CAMERA_ROOTS)[number])) continue;
    const rest = line.slice(split + 1).trim();
    if (rest.startsWith("ERR")) {
      found.set(path, { path, ok: false, names: [], error: rest.slice(3).trim() || "missing" });
      continue;
    }
    const names = rest
      .replace(/^\[/, "")
      .replace(/\]$/, "")
      .split(",")
      .map((name) => name.trim().replace(/^['"]|['"]$/g, ""))
      .filter(Boolean);
    found.set(path, { path, ok: true, names, error: "" });
  }
  return CAMERA_ROOTS.map((path) => found.get(path) ?? { path, ok: false, names: [], error: "no listing" });
}

export function cameraFilePath(root: string, name: string): string {
  return root === "/" ? `/${name}` : `${root}/${name}`;
}

/** Prefer the stock root: /flash, then /sd, then /. Stock HUENIT cameras often have boot.py and no main.py. */
export function chooseCameraRoot(listings: readonly CameraListing[]): string | null {
  const order = ["/flash", "/sd", "/"];
  const ok = order
    .map((path) => listings.find((item) => item.path === path && item.ok))
    .filter((item): item is CameraListing => !!item);
  return ok.find((item) => item.names.includes("boot.py") || item.names.includes("main.py"))?.path
    ?? ok.find((item) => item.names.some((name) => name !== "flash" && name !== "sd"))?.path
    ?? ok[0]?.path
    ?? null;
}

export function cameraBackupPaths(listings: readonly CameraListing[]): string[] {
  const paths: string[] = [];
  for (const listing of listings) {
    if (!listing.ok) continue;
    for (const name of listing.names) {
      if (!name || name === "flash" || name === "sd" || name.includes("/")) continue;
      paths.push(cameraFilePath(listing.path, name));
    }
  }
  return paths;
}

export function relocateCameraSource(source: string, root: string): string {
  if (root === "/flash") return source;
  return source.split("/flash").join(root === "/" ? "" : root);
}

export function rememberCameraRoot(root: string): void {
  localStorage.setItem(CAMERA_BACKUP_ROOT_KEY, root);
}

export function rememberedCameraRoot(): string {
  return localStorage.getItem(CAMERA_BACKUP_ROOT_KEY) || "";
}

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

/** Exact bytes install sends when it re-enters raw REPL. */
export const RAW_REENTER_COMMAND = 'Ctrl-B, Ctrl-C, Ctrl-A, wait "raw REPL"';

let lastCameraCommand = "";

export function noteCameraCommand(command: string): void {
  lastCameraCommand = command.replace(/\s+/g, " ").trim().slice(0, 180);
}

export function cameraLastCommand(): string {
  return lastCameraCommand;
}

function cameraSaid(text: string): string {
  return text.replace(/[^\x20-\x7e]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 180);
}

export function cameraCommandFailure(command: string, detail: string, said = ""): Error {
  noteCameraCommand(command);
  const heard = cameraSaid(said);
  const tail = heard ? ` Camera said: ${heard}` : "";
  return new Error(`${detail} Command: ${command}.${tail}`);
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
  // The running camera script owns the USB serial and would swallow Ctrl-C.
  // CAMREPL asks it to exit so the MicroPython REPL can answer.
  try {
    await repl.write("CAMREPL\n");
    await sleep(fast ? 20 : 250);
  } catch {
    // A camera already at the REPL ignores this line.
  }
  for (const gap of gaps) {
    await repl.write("\x03");
    await sleep(gap);
    await repl.write("\x02");
    await sleep(afterBreak);
  }
  await repl.write("\x03");
  await sleep(fast ? 20 : 400);
}

/** A lone `>` is the raw REPL prompt. Leave it with Ctrl-B and Ctrl-C before entering raw mode again. */
async function leaveRawPromptIfPresent(repl: RawRepl, fast: boolean): Promise<void> {
  const seen = repl.peek().replace(/\s+$/, "");
  const rawPrompt = seen.endsWith(">") && !seen.endsWith(">>>");
  if (!rawPrompt) return;
  await repl.write("\x02");
  await sleep(fast ? 20 : 200);
  await repl.write("\x03");
  await sleep(fast ? 20 : 200);
}

async function tryRawBanner(repl: RawRepl, fast: boolean, timeoutMs: number): Promise<boolean> {
  await leaveRawPromptIfPresent(repl, fast);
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

export const CAMERA_HANG_MESSAGE =
  "The camera did not answer. If it is stuck on the 10% HUENIT loading screen, short-press Standby once and wait for the home screen. Setup will not reset the camera again.";

export interface RawEnterOptions {
  bauds?: readonly number[];
  setBaud?: (baud: number) => Promise<void>;
  reset?: () => Promise<void>;
  log?: (line: string) => void;
  /** Short delays for the mock camera and unit tests. */
  fast?: boolean;
  /** Setup uses one interrupt only. Extra attempts and RTS reset can leave the camera on the 10% screen. */
  attempts?: number;
  allowReset?: boolean;
}

export function cameraLooksHung(capture: string): boolean {
  return /10\s*%/.test(capture) || /loading/i.test(capture);
}

/** Interrupt a running K210/MaixPy main.py and enter raw REPL. Backup must not continue without this. */
export async function enterRaw(repl: RawRepl, options: RawEnterOptions = {}): Promise<"paste" | "raw"> {
  const bauds = options.bauds ?? (options.fast ? CAMERA_REPL_BAUDS : [CAMERA_REPL_BAUD]);
  const fast = options.fast === true;
  const attempts = options.attempts ?? (fast ? 2 : 1);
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
    for (let attempt = 0; attempt < attempts; attempt++) {
      log(`camera REPL interrupt baud ${baud} attempt ${attempt + 1}`);
      if (await tryRawBanner(repl, fast, bannerWait + attempt * (fast ? 40 : 400))) {
        repl.paste = "no";
        log(`camera raw REPL ready at ${baud}`);
        return "raw";
      }
      await sleep((fast ? 30 : 300) * (attempt + 1));
    }
    if (options.allowReset && options.reset) {
      log(`camera REPL RTS reset at ${baud}, then DTR and RTS off`);
      try {
        await options.reset();
      } catch (error) {
        log(`camera reset failed: ${error instanceof Error ? error.message : "reset failed"}`);
      }
      await waitForPromptOrOutput(repl, fast ? 40 : 12000);
      log(`camera waiting for the home screen after reset. ${CAMERA_HANG_MESSAGE}`);
      if (await tryRawBanner(repl, fast, bannerWait)) {
        repl.paste = "no";
        log(`camera raw REPL ready at ${baud} after reset`);
        return "raw";
      }
    }
  }
  const dump = formatReplCapture(repl.rawBytes(), tried);
  log(`camera raw REPL failed\n${dump}`);
  const hang = cameraLooksHung(dump) || !dump.trim()
    ? CAMERA_HANG_MESSAGE
    : CAMERA_HANG_MESSAGE;
  throw new ReplEnterError(`${hang}\nCamera did not answer "raw REPL".\n${dump}`, dump);
}

async function recoverRaw(repl: RawRepl): Promise<void> {
  noteCameraCommand(RAW_REENTER_COMMAND);
  repl.paste = "unknown";
  await repl.write("\x02");
  await sleep(80);
  await repl.write("\x03\x03");
  await sleep(120);
  const interrupted = repl.peek();
  repl.take();
  await repl.write("\x01");
  try {
    await repl.waitFor("raw REPL", 4000);
    repl.take();
    repl.paste = "no";
    return;
  } catch {
    const heard = `${interrupted} ${repl.peek()}`;
    // Owner firmware answers Ctrl-C with KeyboardInterrupt and a soft reboot.
    // The stock boot then needs longer than 4 s before raw REPL can answer.
    if (/soft reboot|KeyboardInterrupt|HUENIT|CanMV/i.test(heard)) {
      await sleep(1500);
      repl.clear();
      await repl.write("\x01");
      try {
        await repl.waitFor("raw REPL", 8000);
        repl.take();
        repl.paste = "no";
        return;
      } catch {
        // Report the original re-entry command and the reboot bytes.
      }
    }
    throw cameraCommandFailure(
      RAW_REENTER_COMMAND,
      'Camera did not answer "raw REPL".',
      `${interrupted} ${repl.peek()}`,
    );
  }
}

/** Stay in the raw REPL already opened for backup. Re-enter only when that session is gone. */
export async function ensureRawRepl(repl: RawRepl): Promise<void> {
  if (repl.paste === "yes" || repl.paste === "no") {
    noteCameraCommand("raw REPL already open");
    return;
  }
  await recoverRaw(repl);
}

function cameraParentDir(path: string): string {
  const cut = path.lastIndexOf("/");
  if (cut <= 0) return "/";
  return path.slice(0, cut);
}

function cameraBaseName(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

/** List one directory. A missing directory returns null. */
export async function listCameraNames(repl: RawRepl, dir: string, paste = true): Promise<string[] | null> {
  const listed = (await execRaw(
    repl,
    `import os\ntry:\n print('|'.join(os.listdir(${JSON.stringify(dir)})))\nexcept Exception:\n print('missing')`,
    CAMERA_LIST_TIMEOUT_MS,
    paste,
  )).trim();
  if (listed === "missing") return null;
  if (!listed) return [];
  return listed.split("|").map((name) => name.trim()).filter(Boolean);
}

async function cameraNameListed(repl: RawRepl, path: string, paste: boolean): Promise<boolean> {
  const names = await listCameraNames(repl, cameraParentDir(path), paste);
  return !!names?.includes(cameraBaseName(path));
}

/** List the parent directory and create it when the camera says it is missing. */
export async function ensureCameraParent(repl: RawRepl, path: string, paste = true): Promise<void> {
  const dir = cameraParentDir(path);
  const listed = await listCameraNames(repl, dir, paste);
  if (listed || dir === "/") return;
  await execRaw(
    repl,
    `import os\ntry:\n os.mkdir(${JSON.stringify(dir)})\nexcept Exception:\n pass\nprint('dir-ready')`,
    CAMERA_LIST_TIMEOUT_MS,
    paste,
  );
  const again = await listCameraNames(repl, dir, paste);
  if (!again) throw new Error(`Camera directory ${dir} is missing.`);
}

/** Remove a camera file. A missing file is already gone. */
export async function removeCameraFile(repl: RawRepl, path: string, paste = true): Promise<void> {
  try {
    if (!(await cameraNameListed(repl, path, paste))) return;
  } catch {
    // Fall through and remove tolerantly if the listing itself failed.
  }
  await execRaw(
    repl,
    `import os\ntry:\n os.remove(${JSON.stringify(path)})\nexcept Exception:\n pass\nprint('removed')`,
    CAMERA_LIST_TIMEOUT_MS,
    paste,
  );
}

/** Rename a camera file. A missing source is left alone. */
export async function renameCameraFile(repl: RawRepl, from: string, to: string, paste = true): Promise<void> {
  try {
    if (!(await cameraNameListed(repl, from, paste))) return;
  } catch {
    // Fall through and rename tolerantly if the listing itself failed.
  }
  await ensureCameraParent(repl, to, paste);
  await execRaw(
    repl,
    `import os\ntry:\n os.rename(${JSON.stringify(from)}, ${JSON.stringify(to)})\nexcept Exception:\n pass\nprint('renamed')`,
    CAMERA_LIST_TIMEOUT_MS,
    paste,
  );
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
  const command = code.split("\n").map((line) => line.trim()).filter(Boolean).slice(0, 2).join(" | ") || "exec";
  noteCameraCommand(command);
  try {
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
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Camera raw mode failed.";
    if (detail.includes("Command:")) throw error instanceof Error ? error : new Error(detail);
    throw cameraCommandFailure(command, detail, repl.peek());
  }
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const value of bytes) binary += String.fromCharCode(value);
  return btoa(binary);
}

export function base64ToBytes(text: string): Uint8Array {
  const clean = text.replace(/[^A-Za-z0-9+/=]/g, "");
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function chunkHash(bytes: Uint8Array): string {
  let hash = 0x811c9dc5;
  for (const value of bytes) {
    hash ^= value;
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function parseCameraSize(text: string): number {
  const lines = text.replace(/\r/g, "").split("\n").map((line) => line.trim()).filter(Boolean);
  const size = Number(lines.at(-1));
  return size;
}

function parseCameraChunk(text: string): { bytes: Uint8Array; reported: number } {
  const lines = text.replace(/\r/g, "").split("\n").map((line) => line.trim()).filter(Boolean);
  const sizeLine = lines.find((line) => /^SIZE\s+\d+$/.test(line) || /^\d+$/.test(line));
  const reported = Number((sizeLine || "").replace(/^SIZE\s+/, ""));
  const encoded = lines.filter((line) => line !== sizeLine && !/^SIZE\s+/.test(line) && !/^\d+$/.test(line)).join("");
  return { bytes: base64ToBytes(encoded), reported };
}

export async function readCameraFile(
  repl: RawRepl,
  path: string,
  paste = true,
  onProgress?: (done: number, total: number) => void,
): Promise<string> {
  let lastError = `Could not read ${path}.`;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      if (!(await cameraNameListed(repl, path, paste))) throw new Error(`Could not read ${path}. ENOENT`);
      const sizeText = await execRaw(repl, `f=open(${JSON.stringify(path)},'rb')\nd=f.read()\nf.close()\nprint(len(d))`, CAMERA_FILE_TIMEOUT_MS, paste);
      const size = parseCameraSize(sizeText);
      if (!Number.isFinite(size) || size < 0) throw new Error(`Could not read ${path}.`);
      if (size === 0) return "";
      const bytes: number[] = [];
      const total = Math.ceil(size / CAMERA_CHUNK_BYTES);
      let part = 0;
      for (let offset = 0; offset < size; offset += CAMERA_CHUNK_BYTES) {
        const want = Math.min(CAMERA_CHUNK_BYTES, size - offset);
        const chunk = await execRaw(
          repl,
          `import ubinascii\nf=open(${JSON.stringify(path)},'rb')\nf.seek(${offset})\nd=f.read(${want})\nf.close()\nprint('SIZE', len(d))\nprint(ubinascii.b2a_base64(d).decode().strip())`,
          CAMERA_FILE_TIMEOUT_MS,
          paste,
        );
        const parsed = parseCameraChunk(chunk);
        if (!Number.isFinite(parsed.reported) || parsed.bytes.length !== parsed.reported || parsed.bytes.length !== want) {
          throw new Error(`Camera chunk from ${path} did not match its length.`);
        }
        for (const value of parsed.bytes) bytes.push(value);
        part += 1;
        onProgress?.(part, total);
      }
      if (bytes.length !== size) throw new Error(`Read ${bytes.length} of ${size} bytes from ${path}.`);
      const text = new TextDecoder().decode(Uint8Array.from(bytes));
      if (/\/(boot|main)\.py$/.test(path)) {
        const { noteCameraFile } = await import("./camera-trace");
        noteCameraFile(path, text);
      }
      return text;
    } catch (error) {
      lastError = error instanceof Error ? error.message : lastError;
      if (attempt === 3) break;
      await sleep(40 * attempt);
    }
  }
  throw new Error(lastError.includes(path) ? lastError : `${path}: ${lastError}`);
}

export async function writeCameraFile(
  repl: RawRepl,
  path: string,
  source: string,
  paste = true,
  onProgress?: (done: number, total: number) => void,
): Promise<void> {
  try {
    await ensureCameraParent(repl, path, paste);
    await listCameraNames(repl, cameraParentDir(path), paste);
    await execRaw(repl, `f=open(${JSON.stringify(path)},'wb')\nf.close()`, CAMERA_FILE_TIMEOUT_MS, paste);
    const bytes = new TextEncoder().encode(source);
    const total = Math.max(1, Math.ceil(bytes.length / CAMERA_CHUNK_BYTES));
    let part = 0;
    for (let i = 0; i < bytes.length; i += CAMERA_CHUNK_BYTES) {
      const slice = bytes.subarray(i, i + CAMERA_CHUNK_BYTES);
      const encoded = bytesToBase64(slice);
      const reply = await execRaw(
        repl,
        `import ubinascii\nd=ubinascii.a2b_base64('${encoded}')\nf=open(${JSON.stringify(path)},'ab')\nf.write(d)\nf.flush()\nf.close()\nprint(len(d))\nn=2166136261\nfor b in d:\n    n^=b\n    n=(n*16777619)&0xffffffff\nprint('%08x'%n)`,
        CAMERA_FILE_TIMEOUT_MS,
        paste,
      );
      const lines = reply.trim().split(/\s+/);
      const size = Number(lines[0]);
      const hash = (lines[1] || "").toLowerCase();
      if (size !== slice.length || hash !== chunkHash(slice)) {
        throw new Error(`${path} chunk ${part + 1} did not match after writing.`);
      }
      part += 1;
      onProgress?.(part, total);
    }
    await execRaw(
      repl,
      "import os\ntry:\n os.sync()\nexcept Exception:\n pass\nprint('synced')",
      CAMERA_FILE_TIMEOUT_MS,
      paste,
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "write failed";
    throw new Error(message.includes(path) ? message : `${path}: ${message}`);
  }
}

export async function verifyCameraFile(
  repl: RawRepl,
  path: string,
  source: string,
  paste = true,
): Promise<{ size: number; hash: string }> {
  if (!(await cameraNameListed(repl, path, paste))) {
    throw new Error(`${path} did not match after writing. Size missing, hash missing.`);
  }
  const reply = await execRaw(repl, cameraFileHashScript(path), 20000, paste);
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
