import { WebSerialPort } from "./web-serial";

const BAUD = 115200;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

class RawRepl {
  private buffer = "";
  constructor(private readonly port: WebSerialPort) {}

  feed(chunk: Uint8Array): void {
    this.buffer += new TextDecoder().decode(chunk);
  }

  async write(text: string): Promise<void> {
    await this.port.write(new TextEncoder().encode(text));
  }

  async waitFor(marker: string, timeoutMs: number): Promise<string> {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (this.buffer.includes(marker)) return this.buffer;
      await sleep(40);
    }
    throw new Error(`Camera did not answer ${JSON.stringify(marker)}.`);
  }

  take(): string {
    const text = this.buffer;
    this.buffer = "";
    return text;
  }
}

async function enterRaw(repl: RawRepl): Promise<void> {
  await repl.write("\r\x03\x03");
  await sleep(800);
  await repl.write("\x01");
  await repl.waitFor("raw REPL", 4000);
  repl.take();
}

async function execRaw(repl: RawRepl, code: string, timeoutMs = 8000): Promise<string> {
  await repl.write(code);
  await repl.write("\x04");
  const reply = await repl.waitFor("\x04>", timeoutMs);
  repl.take();
  if (!reply.startsWith("OK") && !reply.includes("OK")) {
    throw new Error(reply.slice(0, 180) || "Camera raw REPL failed.");
  }
  const body = reply.replace(/^[\s\S]*OK/, "");
  const [stdout, rest] = body.split("\x04");
  const stderr = (rest ?? "").split("\x04")[0] ?? "";
  if (stderr.trim()) throw new Error(stderr.trim());
  return stdout ?? "";
}

async function writeCameraFile(repl: RawRepl, path: string, source: string): Promise<void> {
  await execRaw(repl, `f=open(${JSON.stringify(path)},'wb')\nf.close()`);
  const bytes = new TextEncoder().encode(source);
  for (let i = 0; i < bytes.length; i += 96) {
    const slice = bytes.subarray(i, i + 96);
    const hex = [...slice].map((value) => value.toString(16).padStart(2, "0")).join("");
    await execRaw(
      repl,
      `import ubinascii\nf=open(${JSON.stringify(path)},'ab')\nf.write(ubinascii.unhexlify('${hex}'))\nf.close()`,
    );
  }
}

async function withCameraRepl<T>(onStatus: (text: string) => void, work: (repl: RawRepl) => Promise<T>): Promise<T> {
  if (!navigator.serial) {
    throw new Error("Camera install needs desktop Chrome or Edge. Plug the camera into the computer with its own USB-C cable.");
  }
  const serialPort = await navigator.serial.requestPort();
  const port = new WebSerialPort(serialPort, BAUD);
  await port.open();
  const repl = new RawRepl(port);
  await port.start((chunk) => repl.feed(chunk), () => undefined);
  try {
    onStatus("Interrupting the camera app…");
    await port.setSignals({ dataTerminalReady: false, requestToSend: true });
    await sleep(200);
    await port.setSignals({ dataTerminalReady: true, requestToSend: false });
    await sleep(2500);
    await enterRaw(repl);
    return await work(repl);
  } finally {
    try {
      await repl.write("\x02");
    } catch {
      // Port may already be closed.
    }
    await port.close();
  }
}

async function readCameraFile(repl: RawRepl, path: string): Promise<string> {
  try {
    return await execRaw(repl, `f=open(${JSON.stringify(path)})\nprint(f.read())\nf.close()`);
  } catch {
    return "";
  }
}

/**
 * One-time install: plug the camera into the computer, back up stock main.py,
 * then write the bridge. The camera cannot be programmed through the arm.
 */
export async function installCameraBridge(onStatus: (text: string) => void): Promise<void> {
  await withCameraRepl(onStatus, async (repl) => {
    onStatus("Backing up stock main.py…");
    const current = await readCameraFile(repl, "/flash/main.py");
    const looksLikeBridge = current.includes("bridge.py") || current.includes("/flash/bridge.py");
    if (current.trim() && !looksLikeBridge) {
      await writeCameraFile(repl, "/flash/main.py.bak", current);
    }
    onStatus("Writing bridge.py and main.py…");
    const bridge = await fetch("/camera/bridge.py").then((response) => response.text());
    const main = await fetch("/camera/main.py").then((response) => response.text());
    await writeCameraFile(repl, "/flash/bridge.py", bridge);
    await writeCameraFile(repl, "/flash/main.py", main);
    onStatus("Bridge installed. Remount the camera on the arm and press its button so the bridge starts.");
  });
}

/** Restore the stock camera main.py from the backup written during install. */
export async function restoreCameraBridge(onStatus: (text: string) => void): Promise<void> {
  await withCameraRepl(onStatus, async (repl) => {
    onStatus("Looking for the stock main.py backup…");
    const backup = await readCameraFile(repl, "/flash/main.py.bak");
    if (!backup.trim()) {
      throw new Error("No /flash/main.py.bak backup was found on this camera.");
    }
    onStatus("Restoring stock main.py…");
    await writeCameraFile(repl, "/flash/main.py", backup);
    onStatus("Stock camera software restored. Remount the camera on the arm.");
  });
}
