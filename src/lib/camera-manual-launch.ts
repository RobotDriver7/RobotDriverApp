import { CAMERA_LOAD_WAIT_MS } from "./camera-buttons";
import { sleep } from "./camera-repl";
import { cameraScriptHeard, type CameraScriptHit, type CameraWaitPort } from "./camera-wait";

/** Compact prompt for the known-good manual launch. The camera has no battery and resets on power loss. */
export const CAMERA_MANUAL_PROMPT =
  "1 Standby. 2 Wait ~10s for HUENIT. 3 Hold unlabeled button ~2s. Keep USB plugged in.";

export function manualLaunchStatus(elapsedMs: number, remainingMs: number): string {
  const left = Math.max(0, Math.ceil(remainingMs / 1000));
  if (elapsedMs < CAMERA_LOAD_WAIT_MS) {
    const loadLeft = Math.max(0, Math.ceil((CAMERA_LOAD_WAIT_MS - elapsedMs) / 1000));
    return `HUENIT loading, ${loadLeft} s. Then hold the unlabeled button.`;
  }
  return `Listening at 115200, ${left} s. Hold the unlabeled button ~2 s.`;
}

/** Listen at 115200 until the script answers. Does not interrupt stock or change baud. */
export async function waitForManualCameraLaunch(options: {
  open: () => Promise<CameraWaitPort>;
  timeoutMs?: number;
  loadWaitMs?: number;
  onTick?: (text: string, remainingMs: number) => void;
  cancelled?: () => boolean;
}): Promise<CameraScriptHit> {
  const timeoutMs = options.timeoutMs ?? 90_000;
  const started = Date.now();
  const opened = await options.open();
  let pending = "";
  try {
    if (opened.port.setBaud) await opened.port.setBaud(115200);
    await opened.port.start((chunk) => {
      pending += new TextDecoder().decode(chunk);
    }, () => undefined);
    while (Date.now() - started < timeoutMs) {
      if (options.cancelled?.()) throw new Error("Manual camera launch cancelled.");
      const remaining = Math.max(0, timeoutMs - (Date.now() - started));
      options.onTick?.(manualLaunchStatus(Date.now() - started, remaining), remaining);
      const hit = cameraScriptHeard(pending);
      if (hit) return { ...hit, baud: 115200 };
      if ((Date.now() - started) % 2000 < 80) {
        await opened.port.write(new TextEncoder().encode("CAMPING 1\n"));
      }
      await sleep(40);
    }
  } finally {
    await opened.close();
  }
  throw new Error("No RDCAM READY or CAMPONG reply arrived.");
}
