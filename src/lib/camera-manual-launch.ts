import { sleep } from "./camera-repl";
import { CAMERA_SCRIPT_BAUDS, cameraProbeLog, cameraScriptHeard, type CameraScriptHit, type CameraWaitPort } from "./camera-wait";

/** Compact prompt for the known-good manual launch. The camera has no battery and resets on power loss. */
export const CAMERA_MANUAL_PROMPT =
  "Keep the camera on the phone USB cable. CanMV starts RobotDriver from boot.py. The phone can also start the script.";

export function manualLaunchStatus(elapsedMs: number, remainingMs: number, baud = 115200): string {
  const left = Math.max(0, Math.ceil(remainingMs / 1000));
  if (elapsedMs < 10_000) {
    const loadLeft = Math.max(0, Math.ceil((10_000 - elapsedMs) / 1000));
    return `Waiting for RobotDriver, ${loadLeft} s.`;
  }
  return `Listening at ${baud}, ${left} s. Waiting for the script banner or heartbeat.`;
}

/**
 * After the unlabeled-button hold, reopen the camera port and listen at both
 * script bauds. Stock boot leaves the REPL at 1,500,000. The bridge tries 115200.
 * A banner, heartbeat, or CAMPONG finishes the wait. No interrupt is sent.
 */
export async function waitForManualCameraLaunch(options: {
  open: (baud: number) => Promise<CameraWaitPort>;
  timeoutMs?: number;
  loadWaitMs?: number;
  sliceMs?: number;
  onTick?: (text: string, remainingMs: number) => void;
  onLog?: (text: string) => void;
  cancelled?: () => boolean;
}): Promise<CameraScriptHit> {
  const timeoutMs = options.timeoutMs ?? 90_000;
  const sliceMs = options.sliceMs ?? 1200;
  const started = Date.now();
  let last = "No RDCAM READY, CAMALIVE, or CAMPONG reply arrived.";
  while (Date.now() - started < timeoutMs) {
    if (options.cancelled?.()) throw new Error("Manual camera launch cancelled.");
    for (const baud of CAMERA_SCRIPT_BAUDS) {
      if (Date.now() - started >= timeoutMs) break;
      if (options.cancelled?.()) throw new Error("Manual camera launch cancelled.");
      const remaining = Math.max(0, timeoutMs - (Date.now() - started));
      options.onTick?.(manualLaunchStatus(Date.now() - started, remaining, baud), remaining);
      let opened: CameraWaitPort | null = null;
      let pending = "";
      try {
        opened = await options.open(baud);
        if (opened.port.setBaud) await opened.port.setBaud(baud);
        await opened.port.start((chunk) => {
          pending += new TextDecoder().decode(chunk);
        }, () => undefined);
        const listenUntil = Math.min(Date.now() + sliceMs, started + timeoutMs);
        while (Date.now() < listenUntil) {
          if (options.cancelled?.()) throw new Error("Manual camera launch cancelled.");
          const hit = cameraScriptHeard(pending);
          if (hit) {
            options.onLog?.(cameraProbeLog(baud, pending));
            return { ...hit, baud };
          }
          await sleep(40);
        }
        const camping = new TextEncoder().encode("CAMPING 1\n");
        await opened.port.write(camping);
        const replyUntil = Math.min(Date.now() + sliceMs, started + timeoutMs);
        while (Date.now() < replyUntil) {
          if (options.cancelled?.()) throw new Error("Manual camera launch cancelled.");
          const hit = cameraScriptHeard(pending);
          if (hit) {
            options.onLog?.(cameraProbeLog(baud, pending));
            return { ...hit, baud };
          }
          await sleep(40);
        }
        options.onLog?.(cameraProbeLog(baud, pending));
        last = `No banner or heartbeat at ${baud} baud.`;
      } catch (error) {
        if (options.cancelled?.() || (error instanceof Error && /cancelled/i.test(error.message))) throw error;
        last = error instanceof Error ? error.message : last;
        options.onLog?.(`Probe ${baud} baud: ${last}`);
      } finally {
        if (opened) await opened.close();
      }
    }
  }
  throw new Error(last);
}
