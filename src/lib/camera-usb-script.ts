import { CAMERA_REPL_BAUD, sleep } from "./camera-repl";
import { emptyAssembly, finishCameraImage, ingestCameraLine } from "./camera-bridge";
import { disconnectCameraInstall, cameraInstallConnected } from "./camera-install";
import { openCameraDiagPort } from "./camera-report";
import { stopCameraPhoneHeartbeat } from "./camera-phone-link";

async function withUsbScript<T>(run: (write: (line: string) => Promise<void>, lines: string[]) => Promise<T>): Promise<T> {
  stopCameraPhoneHeartbeat();
  if (cameraInstallConnected()) await disconnectCameraInstall(false);
  const opened = await openCameraDiagPort(CAMERA_REPL_BAUD, false);
  const lines: string[] = [];
  let pending = "";
  await opened.port.start((chunk) => {
    pending += new TextDecoder().decode(chunk);
    const parts = pending.split(/\r?\n/);
    pending = parts.pop() ?? "";
    for (const line of parts) if (line.trim()) lines.push(line.trim());
  }, () => undefined);
  try {
    return await run(async (line) => {
      const text = line.endsWith("\n") ? line : `${line}\n`;
      await opened.port.write(new TextEncoder().encode(text));
    }, lines);
  } finally {
    await opened.port.close();
  }
}

async function waitFor(lines: string[], test: (line: string) => boolean, timeoutMs: number): Promise<string | null> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const hit = lines.find(test);
    if (hit) return hit;
    await sleep(30);
  }
  return null;
}

/** Listen for the camera boot text after launch. Does not write camera files. */
export async function captureCameraBootOutput(preferMock: boolean, waitMs = 2200): Promise<string> {
  if (preferMock) return "RDCAM BOOT\nRDCAM READY mock";
  stopCameraPhoneHeartbeat();
  if (cameraInstallConnected()) await disconnectCameraInstall(false);
  const opened = await openCameraDiagPort(CAMERA_REPL_BAUD, false);
  let text = "";
  try {
    await opened.port.start((chunk) => {
      text += new TextDecoder().decode(chunk);
      if (text.length > 4000) text = text.slice(-3000);
    }, () => undefined);
    await sleep(waitMs);
    return text.replace(/\s+/g, " ").trim();
  } finally {
    await opened.port.close();
  }
}

/** Read the camera crash log over the phone USB cable. */
export async function readCameraCrashLog(timeoutMs = 1500): Promise<string> {
  return withUsbScript(async (write, lines) => {
    await write("CAMLOG");
    const line = await waitFor(lines, (item) => /\bCAMLOG\b/i.test(item), timeoutMs);
    return line || "";
  });
}

const SCRIPT_REPLY = /\b(CAMPONG|CAMREADY|CAMALIVE|RDCAM READY)\b/i;

/** Ask the running camera script over the phone USB cable. The arm is not used. */
export async function pingCameraUsbScript(timeoutMs = 2500): Promise<{ running: boolean; version: number | null; line: string; screenError: string; baud: number }> {
  let last = { running: false, version: null as number | null, line: "", screenError: "", baud: 115200 };
  for (const baud of [115200, 1_500_000]) {
    stopCameraPhoneHeartbeat();
    if (cameraInstallConnected()) await disconnectCameraInstall(false);
    const opened = await openCameraDiagPort(baud, false);
    const lines: string[] = [];
    let pending = "";
    try {
      await opened.port.start((chunk) => {
        pending += new TextDecoder().decode(chunk);
        const parts = pending.split(/\r?\n/);
        pending = parts.pop() ?? "";
        for (const line of parts) if (line.trim()) lines.push(line.trim());
        if (pending.trim()) lines.push(pending.trim());
      }, () => undefined);
      const heard = lines.find((item) => SCRIPT_REPLY.test(item));
      if (!heard) {
        await opened.port.write(new TextEncoder().encode("CAMPING 1\n"));
      }
      const line = heard || await waitFor(lines, (item) => SCRIPT_REPLY.test(item) && !/^CAMPING\b/i.test(item), timeoutMs);
      if (line && SCRIPT_REPLY.test(line) && !/^CAMPING\b/i.test(line)) {
        const version = line.match(/\bv(\d+)\b/i)?.[1];
        const screenError = line.match(/\bERR\b\s*(.*)$/i)?.[1]?.trim() || "";
        return { running: true, version: version ? Number(version) : null, line, screenError, baud };
      }
      last = { running: false, version: null, line: "", screenError: "", baud };
    } finally {
      await opened.port.close();
    }
  }
  return last;
}

/** Show the same 3-second countdown on the camera, then take the picture. */
export async function countdownAndSnapCameraUsb(
  onTick: (left: number) => void,
  timeoutMs = 12000,
): Promise<Uint8Array> {
  return withUsbScript(async (write, lines) => {
    const state = emptyAssembly();
    await write("CAMPING 1");
    const pong = await waitFor(lines, (item) => /\bCAMPONG\b/i.test(item), 2500);
    if (!pong) throw new Error("The camera script did not answer on the phone USB cable.");
    await write("CAMCOUNT 3");
    for (const left of [3, 2, 1]) {
      onTick(left);
      await sleep(1000);
    }
    await write("CAMSNAP 35 half");
    const started = Date.now();
    let seen = 0;
    while (Date.now() - started < timeoutMs) {
      while (seen < lines.length) ingestCameraLine(state, lines[seen++]!);
      if (state.done) return finishCameraImage(state);
      await sleep(30);
    }
    throw new Error("The camera script answered, but the USB picture did not finish.");
  });
}

/** Take a picture from the running camera script over the phone USB cable. */
export async function snapCameraUsbScript(timeoutMs = 12000): Promise<Uint8Array> {
  return countdownAndSnapCameraUsb(() => undefined, timeoutMs);
}
