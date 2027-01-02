/** Why a first camera install cannot travel through the arm. */
export const ARM_CAMERA_INSTALL_BLOCKED =
  "The arm cannot write the camera files for this install. The camera MicroPython REPL is the camera USB serial. Stock boot leaves that serial at 1500000. Stock robot.py uses the arm UART only to send G-code and read ok, and the public camera dump has no file-write command on that UART. The phone talks to the arm as a Marlin host, so raw REPL bytes are parsed as arm commands and are not a camera REPL session. Plug the camera into the phone for this install. After camera software 26 is on the camera, later updates can use the arm relay.";

export const CAMERA_ARM_FILES = [
  "rd_file.py",
  "bridge.py",
  "menu.py",
  "rd_heap.py",
  "rd_uart.py",
  "rd_link.py",
  "rd_find.py",
  "rd_job.py",
  "rd_ai.py",
  "rd_lcd.py",
  "safe_main.py",
  "main.py",
  "boot.py",
  "rd_version",
] as const;

export const CAMERA_FILE_CHUNK = 32;

export function cameraFileSum(data: Uint8Array): number {
  let total = 0;
  for (const byte of data) total = (total + byte) & 0xffff;
  return total;
}

/** True when a CAMFILE Q read-back matches the bytes that should be on the camera. */
export function cameraFileMatches(checked: { size: number; sum: number }, text: string): boolean {
  const bytes = new TextEncoder().encode(text);
  return checked.size === bytes.length && checked.sum === cameraFileSum(bytes);
}

export function cameraFileHex(data: Uint8Array): string {
  return [...data].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function cameraFileChunks(text: string, chunk = CAMERA_FILE_CHUNK): Array<{ seq: number; sum: number; hex: string }> {
  const bytes = new TextEncoder().encode(text);
  const chunks: Array<{ seq: number; sum: number; hex: string }> = [];
  for (let offset = 0, seq = 0; offset < bytes.length; offset += chunk, seq += 1) {
    const piece = bytes.slice(offset, offset + chunk);
    chunks.push({ seq, sum: cameraFileSum(piece), hex: cameraFileHex(piece) });
  }
  return chunks;
}

export function cameraRelayLine(payload: string): string {
  const line = `M118 P0 ${payload}`;
  if (line.length > 150) throw new Error("Camera relay line is too long for the arm.");
  return line;
}

export interface CameraRelay {
  command: (line: string, timeoutMs: number) => Promise<{ ok: boolean; lines: string[] }>;
  onLine: (listener: (line: string) => void) => () => void;
}

function payloadOf(line: string): string {
  return line.trim().replace(/^M118\s+(?:P\d+\s+)?/i, "").replace(/^echo:\s*/i, "");
}

async function ask(relay: CameraRelay, payload: string, match: RegExp, timeoutMs = 4000): Promise<string> {
  const lines: string[] = [];
  const stop = relay.onLine((line) => lines.push(payloadOf(line)));
  try {
    const result = await relay.command(cameraRelayLine(payload), timeoutMs);
    for (const line of result.lines) lines.push(payloadOf(line));
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
      const hit = lines.find((line) => match.test(line));
      if (hit) return hit;
      if (lines.some((line) => /^CAMERR\b/i.test(line))) {
        throw new Error(lines.find((line) => /^CAMERR\b/i.test(line)) || "Camera file write failed.");
      }
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
  } finally {
    stop();
  }
  throw new Error(`The camera did not answer ${payload.split(" ").slice(0, 3).join(" ")}.`);
}

export async function cameraRelaySupportsFiles(relay: CameraRelay): Promise<boolean> {
  try {
    const line = await ask(relay, "CAMFILE Q rd_version", /^CAMFILE SUM rd_version\b/i, 2500);
    return /^CAMFILE SUM rd_version\b/i.test(line);
  } catch {
    return false;
  }
}

/** Read one camera file's size and sum back through the arm relay. */
export async function queryCameraFileThroughArm(relay: CameraRelay, name: string): Promise<{ size: number; sum: number; line: string }> {
  const line = await ask(relay, `CAMFILE Q ${name}`, new RegExp(`^CAMFILE SUM ${name}\\b`, "i"), 4000);
  const parts = line.trim().split(/\s+/);
  return { size: Number(parts[3] || 0), sum: Number(parts[4] || 0), line };
}

async function writeOne(relay: CameraRelay, name: string, text: string, onStatus: (text: string) => void): Promise<void> {
  const bytes = new TextEncoder().encode(text);
  const sum = cameraFileSum(bytes);
  await ask(relay, `CAMFILE K ${name}`, new RegExp(`^CAMFILE OK K ${name}\\b`));
  let offset = 0;
  try {
    const at = await ask(relay, `CAMFILE N ${name}`, new RegExp(`^CAMFILE AT ${name}\\b`));
    offset = Number(at.trim().split(/\s+/).pop() || 0);
  } catch {
    offset = 0;
  }
  if (offset > bytes.length) offset = 0;
  const chunks = cameraFileChunks(text);
  const startSeq = Math.floor(offset / CAMERA_FILE_CHUNK);
  if (offset % CAMERA_FILE_CHUNK !== 0) offset = 0;
  if (offset > 0 && startSeq > 0) {
    await ask(relay, `CAMFILE R ${name} ${offset}`, new RegExp(`^CAMFILE OK R ${name}\\b`));
  } else {
    await ask(relay, `CAMFILE B ${name} ${bytes.length} ${sum}`, new RegExp(`^CAMFILE OK B ${name}\\b`));
  }
  for (const chunk of chunks) {
    if (chunk.seq < startSeq && offset > 0) continue;
    onStatus(`Sending ${name}, part ${chunk.seq + 1} of ${chunks.length}.`);
    await ask(
      relay,
      `CAMFILE D ${name} ${chunk.seq} ${chunk.sum} ${chunk.hex}`,
      new RegExp(`^CAMFILE OK D ${name} ${chunk.seq}\\b`),
    );
  }
  await ask(relay, `CAMFILE E ${name} ${sum} ${bytes.length}`, new RegExp(`^CAMFILE OK E ${name}\\b`));
  const checked = await ask(relay, `CAMFILE Q ${name}`, new RegExp(`^CAMFILE SUM ${name}\\b`));
  const parts = checked.trim().split(/\s+/);
  if (Number(parts[3]) !== bytes.length || Number(parts[4]) !== sum) {
    throw new Error(`The camera copy of ${name} did not match.`);
  }
}

export async function restoreCameraFilesThroughArm(relay: CameraRelay, names: readonly string[], onStatus: (text: string) => void): Promise<void> {
  for (const name of names) {
    onStatus(`Putting the backup of ${name} back.`);
    try {
      await ask(relay, `CAMFILE U ${name}`, new RegExp(`^CAMFILE OK U ${name}\\b`));
    } catch {
      // A file that was never backed up stays as it is.
    }
  }
}

/** Write camera files through the arm relay. Backup first. Restore those backups if a write fails. */
export async function installCameraFilesThroughArm(
  relay: CameraRelay,
  files: Array<{ name: string; text: string }>,
  onStatus: (text: string) => void,
): Promise<void> {
  const written: string[] = [];
  try {
    for (const file of files) {
      onStatus(`Backing up ${file.name} on the camera.`);
      await writeOne(relay, file.name, file.text, onStatus);
      written.push(file.name);
    }
  } catch (error) {
    await restoreCameraFilesThroughArm(relay, written, onStatus);
    throw error;
  }
}
