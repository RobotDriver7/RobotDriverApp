import type { BytePort } from "./bytes";
import { cameraLaunchWaitText } from "./camera-buttons";
import { sleep } from "./camera-repl";

/** Script bauds to poll. The bridge sets the REPL UART to 115200 after launch. */
export const CAMERA_SCRIPT_BAUDS = [115200, 1_500_000] as const;
export const CAMERA_PROBE_MS = 24_000;
export const CAMERA_PROBE_SLICE_MS = 3_000;
export const CAMERA_PROBE_ROUNDS = 2;
export const CAMERA_SCRIPT_WAIT_MS = 90_000;

export interface CameraScriptHit {
  version: number | null;
  line: string;
  baud: number;
}

export interface CameraWaitPort {
  port: BytePort;
  close: () => Promise<void>;
}

const HEARD = /\b(RDCAM READY|CAMPONG|CAMREADY|CAMALIVE)\b/i;

/** True when a line is the startup banner or a script reply. An echoed CAMPING is not a reply. */
export function cameraScriptHeard(text: string): CameraScriptHit | null {
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim().replace(/^M118\s+(?:P\d+\s+)?/i, "").replace(/^echo:\s*/i, "");
    if (!line || /^CAMPING\b/i.test(line) || !HEARD.test(line)) continue;
    if (/\bCAMPONG\b/i.test(line) && !/\bv\d+\b/i.test(line)) continue;
    const version = line.match(/\bv(\d+)\b/i)?.[1];
    return { version: version ? Number(version) : null, line, baud: 0 };
  }
  const flat = text.replace(/\s+/g, " ");
  const loose = flat.match(/\b(RDCAM READY|CAMREADY|CAMALIVE|CAMPONG)\b[^A-Za-z]{0,24}(?:v(\d+))?/i);
  if (loose && !/^CAMPING\b/i.test(flat.trim()) && (!/^CAMPONG\b/i.test(loose[1] || "") || loose[2])) {
    return { version: loose[2] ? Number(loose[2]) : null, line: loose[0].trim(), baud: 0 };
  }
  return null;
}

/** Stock HUENIT home, or the stock REPL echoing a command back. */
export function stockHomeHeard(text: string): boolean {
  return /viewPage|switch_view|\[CANMV\]|>>>|raw REPL|MicroPython/i.test(text);
}

/** The stock REPL echoes CAMPING. That means the REPL is live, not that our script answered. */
export function cameraReplEcho(text: string): boolean {
  return /\bCAMPING\b/i.test(text) && !/\bCAMPONG\b/i.test(text) && !cameraScriptHeard(text);
}

function interruptByte(data: Uint8Array): boolean {
  return data.some((value) => value === 0x03 || value === 0x02 || value === 0x01);
}

/**
 * Wait for the camera script without interrupting it.
 * Opens the port once, polls 115200 and 1500000, listens for the banner,
 * and may send CAMPING. Never writes Ctrl-C, Ctrl-B, or Ctrl-A.
 */
export function cameraProbeLog(baud: number, bytes: string): string {
  const shown = bytes.replace(/[^\x20-\x7e\r\n]/g, ".").replace(/\s+/g, " ").trim();
  return `Probe ${baud} baud: ${shown || "no bytes"}`;
}

export async function waitForCameraScriptPassive(options: {
  open: (baud: number) => Promise<CameraWaitPort>;
  timeoutMs?: number;
  bauds?: readonly number[];
  onTick?: (text: string, remainingMs: number) => void;
  onLog?: (text: string) => void;
  sliceMs?: number;
  rounds?: number;
  /** The post-install wait keeps probing. Stock-home text must not abort that wait. */
  abortOnStockHome?: boolean;
}): Promise<CameraScriptHit> {
  const timeoutMs = options.timeoutMs ?? CAMERA_SCRIPT_WAIT_MS;
  const bauds = options.bauds ?? CAMERA_SCRIPT_BAUDS;
  const sliceMs = options.sliceMs ?? CAMERA_PROBE_SLICE_MS;
  const rounds = options.rounds ?? CAMERA_PROBE_ROUNDS;
  const abortOnStockHome = options.abortOnStockHome !== false;
  const started = Date.now();
  const writes: Uint8Array[] = [];
  let last = "No banner or CAMPING reply arrived.";
  const opened = await options.open(bauds[0] ?? 115200);
  let pending = "";
  let baud = bauds[0] ?? 115200;
  try {
    await opened.port.start((chunk) => {
      pending += new TextDecoder().decode(chunk);
    }, () => undefined);
    let round = 0;
    while (Date.now() - started < timeoutMs && (options.rounds == null || round < rounds || timeoutMs >= CAMERA_SCRIPT_WAIT_MS)) {
      round += 1;
      const remaining = Math.max(0, timeoutMs - (Date.now() - started));
      options.onTick?.(cameraLaunchWaitText(remaining), remaining);
      for (const nextBaud of bauds) {
        if (Date.now() - started >= timeoutMs) break;
        if (nextBaud !== baud && opened.port.setBaud) {
          if (pending) options.onLog?.(cameraProbeLog(baud, pending));
          pending = "";
          await opened.port.setBaud(nextBaud);
          baud = nextBaud;
        }
        const listenUntil = Math.min(Date.now() + sliceMs, started + timeoutMs);
        while (Date.now() < listenUntil) {
          const hit = cameraScriptHeard(pending);
          if (hit) {
            options.onLog?.(cameraProbeLog(baud, pending));
            return { ...hit, baud };
          }
          if (abortOnStockHome && (stockHomeHeard(pending) || cameraReplEcho(pending))) {
            options.onLog?.(cameraProbeLog(baud, pending));
            throw new Error("Stock HUENIT home is running.");
          }
          await sleep(40);
        }
        const camping = new TextEncoder().encode("CAMPING 1\n");
        if (interruptByte(camping)) throw new Error("Camera wait refused an interrupt.");
        writes.push(camping);
        await opened.port.write(camping);
        const replyUntil = Math.min(Date.now() + sliceMs, started + timeoutMs);
        while (Date.now() < replyUntil) {
          const hit = cameraScriptHeard(pending);
          if (hit) {
            options.onLog?.(cameraProbeLog(baud, pending));
            return { ...hit, baud };
          }
          if (abortOnStockHome && (stockHomeHeard(pending) || cameraReplEcho(pending))) {
            options.onLog?.(cameraProbeLog(baud, pending));
            throw new Error("Stock HUENIT home is running.");
          }
          await sleep(40);
        }
        options.onLog?.(cameraProbeLog(baud, pending));
        last = `No banner or CAMPING reply at ${baud} baud.`;
      }
      if (options.rounds != null && round >= rounds && timeoutMs < CAMERA_SCRIPT_WAIT_MS) break;
    }
  } finally {
    await opened.close();
  }
  if (writes.some(interruptByte)) throw new Error("Camera wait sent an interrupt.");
  throw new Error(last);
}

/** Short passive probe. Returns null when the RobotDriver script does not answer. */
export async function probeRunningCameraScript(options: {
  open: (baud: number) => Promise<CameraWaitPort>;
  timeoutMs?: number;
  bauds?: readonly number[];
  sliceMs?: number;
  onTick?: (text: string, remainingMs: number) => void;
  onLog?: (text: string) => void;
}): Promise<CameraScriptHit | null> {
  try {
    return await waitForCameraScriptPassive({
      ...options,
      timeoutMs: options.timeoutMs ?? CAMERA_PROBE_MS,
      sliceMs: options.sliceMs ?? CAMERA_PROBE_SLICE_MS,
      rounds: CAMERA_PROBE_ROUNDS,
    });
  } catch {
    return null;
  }
}

/** Ask a running script to leave the USB link and return the REPL. No interrupt. */
export async function exitRunningCameraScript(options: {
  open: (baud: number) => Promise<CameraWaitPort>;
  baud: number;
}): Promise<void> {
  const opened = await options.open(options.baud);
  try {
    await opened.port.start(() => undefined, () => undefined);
    const line = new TextEncoder().encode("CAMREPL\n");
    if (interruptByte(line)) throw new Error("Camera exit refused an interrupt.");
    await opened.port.write(line);
    await sleep(400);
  } finally {
    await opened.close();
  }
}

/** What setup should do after a prompt, without waiting for another tap. */
export function nextCameraSetupAction(input: {
  scriptVersion: number | null;
  stockHome: boolean;
  currentVersion: number;
}): "picture" | "update" | "install" | "wait" {
  if (input.scriptVersion && input.scriptVersion >= input.currentVersion) return "picture";
  if (input.scriptVersion) return "update";
  if (input.stockHome) return "install";
  return "wait";
}

export function runningCameraStatus(version: number | null, current: boolean): string {
  const label = version ? `v${version}` : "unknown version";
  return current
    ? `RobotDriver camera already running (${label}), skipping install`
    : `RobotDriver camera already running (${label}), opening the update`;
}
