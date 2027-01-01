import { emptyAssembly, finishCameraImage, ingestCameraLine, type CameraAssembly } from "./camera-bridge";

export const CAMERA_BLE_SNAP_COMMAND = "M118 P0 CAMSNAP 15 half";

export interface CameraBleLink {
  send(line: string): Promise<void>;
  onLine(listener: (line: string) => void): () => void;
}

export function missingCameraChunks(state: CameraAssembly): number[] {
  if (!state.header) return [];
  const missing: number[] = [];
  for (let i = 0; i < state.header.chunks; i++) {
    if (!state.chunks.has(i)) missing.push(i);
  }
  return missing;
}

export function cameraSnapProgress(state: CameraAssembly): number {
  if (!state.header?.chunks) return 0;
  return Math.round((state.chunks.size / state.header.chunks) * 100);
}

/** Pull one arm-relayed JPEG. Missing CAMD chunks are requested again. */
export async function receiveArmCameraImage(
  link: CameraBleLink,
  options: {
    timeoutMs?: number;
    retries?: number;
    onProgress?: (percent: number) => void;
  } = {},
): Promise<Uint8Array> {
  const state = emptyAssembly();
  const stop = link.onLine((line) => {
    ingestCameraLine(state, line);
    options.onProgress?.(cameraSnapProgress(state));
  });
  try {
    await link.send(CAMERA_BLE_SNAP_COMMAND);
    const started = Date.now();
    const timeoutMs = options.timeoutMs ?? 20000;
    const retries = options.retries ?? 3;
    while (Date.now() - started < timeoutMs) {
      if (state.error) throw new Error(`Camera snapshot failed: ${state.error}`);
      if (state.done && state.header && missingCameraChunks(state).length === 0) {
        options.onProgress?.(100);
        return finishCameraImage(state);
      }
      if (state.done && state.header) {
        for (let attempt = 0; attempt < retries; attempt++) {
          const missing = missingCameraChunks(state);
          if (!missing.length) break;
          for (const index of missing) await link.send(`M118 P0 CAMGET ${index}`);
          await delay(30);
        }
        if (missingCameraChunks(state).length === 0) {
          options.onProgress?.(100);
          return finishCameraImage(state);
        }
      }
      await delay(15);
    }
    throw new Error(`Camera snapshot timed out at ${cameraSnapProgress(state)}%.`);
  } finally {
    stop();
  }
}

export function previewOverBluetoothLabel(fps: number): string {
  const shown = Math.max(0, Math.round(fps * 10) / 10);
  return `Preview over Bluetooth ~${shown} fps`;
}

export function bluetoothPreviewAllowed(input: { jobRunning: boolean; motionBusy: boolean }): boolean {
  return !input.jobRunning && !input.motionBusy;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
