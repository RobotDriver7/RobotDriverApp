import type { BytePort } from "./bytes";
import { cameraLaunchWaitText } from "./camera-buttons";
import { sleep } from "./camera-repl";

/** Script bauds to poll. Probe 1500000 first, then 115200. The bridge listens at 115200. */
export const CAMERA_SCRIPT_BAUDS = [1_500_000, 115200] as const;
export const CAMERA_PROBE_MS = 5_000;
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

/** True when a line is the startup banner or a script reply. */
export function cameraScriptHeard(text: string): CameraScriptHit | null {
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || !HEARD.test(line)) continue;
    const version = line.match(/\bv(\d+)\b/i)?.[1];
    return { version: version ? Number(version) : null, line, baud: 0 };
  }
  return null;
}

function interruptByte(data: Uint8Array): boolean {
  return data.some((value) => value === 0x03 || value === 0x02 || value === 0x01);
}

/**
 * Wait for the camera script without interrupting it.
 * Opens the port once, polls 115200 and 1500000, listens for the banner,
 * and may send CAMPING. Never writes Ctrl-C, Ctrl-B, or Ctrl-A.
 */
export async function waitForCameraScriptPassive(options: {
  open: (baud: number) => Promise<CameraWaitPort>;
  timeoutMs?: number;
  bauds?: readonly number[];
  onTick?: (text: string, remainingMs: number) => void;
  sliceMs?: number;
}): Promise<CameraScriptHit> {
  const timeoutMs = options.timeoutMs ?? CAMERA_SCRIPT_WAIT_MS;
  const bauds = options.bauds ?? CAMERA_SCRIPT_BAUDS;
  const sliceMs = options.sliceMs ?? 700;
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
    while (Date.now() - started < timeoutMs) {
      const remaining = Math.max(0, timeoutMs - (Date.now() - started));
      options.onTick?.(cameraLaunchWaitText(remaining), remaining);
      for (const nextBaud of bauds) {
        if (Date.now() - started >= timeoutMs) break;
        if (nextBaud !== baud && opened.port.setBaud) {
          pending = "";
          await opened.port.setBaud(nextBaud);
          baud = nextBaud;
        }
        const listenUntil = Date.now() + sliceMs;
        while (Date.now() < listenUntil) {
          const hit = cameraScriptHeard(pending);
          if (hit) return { ...hit, baud };
          await sleep(40);
        }
        const camping = new TextEncoder().encode("CAMPING 1\n");
        if (interruptByte(camping)) throw new Error("Camera wait refused an interrupt.");
        writes.push(camping);
        await opened.port.write(camping);
        const replyUntil = Date.now() + sliceMs;
        while (Date.now() < replyUntil) {
          const hit = cameraScriptHeard(pending);
          if (hit) return { ...hit, baud };
          await sleep(40);
        }
        last = `No banner or CAMPING reply at ${baud} baud.`;
      }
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
}): Promise<CameraScriptHit | null> {
  try {
    return await waitForCameraScriptPassive({
      ...options,
      timeoutMs: options.timeoutMs ?? CAMERA_PROBE_MS,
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

export function runningCameraStatus(version: number | null, current: boolean): string {
  const label = version ? `v${version}` : "unknown version";
  return current
    ? `RobotDriver camera already running (${label}), skipping install`
    : `RobotDriver camera already running (${label}), opening the update`;
}
