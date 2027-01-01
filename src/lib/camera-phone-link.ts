import { CAMERA_REPL_BAUD } from "./camera-repl";
import { openGrantedCameraUsbPort } from "./camera-usb";

/** The camera marks the phone connected only after it hears this on the REPL UART. */
export const CAMERA_PHONE_HEARTBEAT = "CAMPING 1\n";
export const CAMERA_PHONE_HEARTBEAT_MS = 2000;

let timer: ReturnType<typeof setInterval> | null = null;
let busy = false;

export function cameraPhoneLinkStatus(heardAt: number | null, now: number, staleMs = 6000): {
  connected: boolean;
  label: string;
} {
  if (!heardAt) return { connected: false, label: "Phone: not connected" };
  const age = Math.max(0, now - heardAt);
  if (age >= staleMs) return { connected: false, label: "Phone: not connected" };
  return { connected: true, label: "Phone: connected" };
}

async function sendHeartbeat(): Promise<void> {
  if (busy) return;
  busy = true;
  try {
    const opened = await openGrantedCameraUsbPort(CAMERA_REPL_BAUD);
    if (!opened) return;
    try {
      await opened.port.start(() => undefined, () => undefined);
      await opened.port.write(new TextEncoder().encode(CAMERA_PHONE_HEARTBEAT));
    } finally {
      await opened.port.close();
    }
  } catch {
    // The next heartbeat tries again. A picture or setup step may own the port.
  } finally {
    busy = false;
  }
}

/** Keep telling the running camera script that the phone app is here. */
export function startCameraPhoneHeartbeat(): void {
  if (timer) return;
  void sendHeartbeat();
  timer = setInterval(() => {
    void sendHeartbeat();
  }, CAMERA_PHONE_HEARTBEAT_MS);
}

export function stopCameraPhoneHeartbeat(): void {
  if (!timer) return;
  clearInterval(timer);
  timer = null;
}
