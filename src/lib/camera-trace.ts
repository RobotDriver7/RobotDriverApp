import type { BytePort } from "./bytes";

const TRACE_LIMIT = 400;
const RX_KEEP = 2048;

export interface CameraTraceEvent {
  at: string;
  ms: number;
  kind: "open" | "close" | "baud" | "in" | "out" | "note" | "error" | "file" | "launch";
  baud?: number;
  label?: string;
  text?: string;
  hex?: string;
  bytes?: number;
}

const startedAt = Date.now();
const events: CameraTraceEvent[] = [];
let rxTail = new Uint8Array(0);
let lastHeard = "";

function stamp(): { at: string; ms: number } {
  return { at: new Date().toISOString(), ms: Date.now() - startedAt };
}

function hexOf(bytes: Uint8Array): string {
  return [...bytes].map((value) => value.toString(16).padStart(2, "0")).join(" ");
}

function push(event: Omit<CameraTraceEvent, "at" | "ms">): void {
  events.push({ ...stamp(), ...event });
  if (events.length > TRACE_LIMIT) events.splice(0, events.length - TRACE_LIMIT);
}

export function resetCameraTrace(): void {
  events.length = 0;
  rxTail = new Uint8Array(0);
  lastHeard = "";
}

export function noteCameraTrace(kind: CameraTraceEvent["kind"], text: string, baud?: number): void {
  push({ kind, text, baud });
  if (kind === "launch" || kind === "note") lastHeard = text;
}

export function noteCameraFile(name: string, text: string): void {
  push({ kind: "file", label: name, text, bytes: text.length });
}

export function noteCameraError(where: string, error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);
  push({ kind: "error", label: where, text: message });
  lastHeard = `${where}: ${message}`;
}

export function cameraTraceLastHeard(): string {
  return lastHeard || "No camera reply was recorded.";
}

export function cameraTraceRxHex(): string {
  return rxTail.length ? hexOf(rxTail) : "no bytes";
}

function rememberRx(chunk: Uint8Array): void {
  const next = new Uint8Array(rxTail.length + chunk.length);
  next.set(rxTail);
  next.set(chunk, rxTail.length);
  rxTail = next.length > RX_KEEP ? next.slice(next.length - RX_KEEP) : next;
  const text = new TextDecoder("utf-8", { fatal: false }).decode(chunk).replace(/\s+/g, " ").trim();
  if (text) lastHeard = text.slice(-180);
}

export function formatCameraTrace(): string {
  const lines = [
    "Setup serial trace",
    `Events kept: ${events.length}`,
    `Last heard: ${cameraTraceLastHeard()}`,
    "",
    "Last 2 KB received, hex",
    cameraTraceRxHex(),
    "",
    "Events",
  ];
  if (!events.length) lines.push("No camera serial events were recorded.");
  for (const event of events) {
    const baud = event.baud != null ? ` baud ${event.baud}` : "";
    const label = event.label ? ` ${event.label}` : "";
    const size = event.bytes != null ? ` ${event.bytes} bytes` : "";
    const body = event.text ? ` ${event.text}` : "";
    const hex = event.hex ? ` hex ${event.hex}` : "";
    lines.push(`${event.at} +${event.ms}ms ${event.kind}${baud}${label}${size}${body}${hex}`);
  }
  return lines.join("\n");
}

export function traceCameraPort(port: BytePort, label: string, baud: number): BytePort {
  let currentBaud = baud;
  push({ kind: "open", label, baud: currentBaud });
  const traced: BytePort & { paceMs?: number } = {
    paceMs: (port as BytePort & { paceMs?: number }).paceMs,
    async write(data) {
      push({ kind: "out", label, baud: currentBaud, bytes: data.length, hex: hexOf(data), text: new TextDecoder("utf-8", { fatal: false }).decode(data).replace(/\s+/g, " ").trim() });
      try {
        await port.write(data);
      } catch (error) {
        noteCameraError(`${label} write`, error);
        throw error;
      }
    },
    async start(onChunk, onClose) {
      try {
        await port.start((chunk) => {
          rememberRx(chunk);
          push({ kind: "in", label, baud: currentBaud, bytes: chunk.length, hex: hexOf(chunk), text: new TextDecoder("utf-8", { fatal: false }).decode(chunk).replace(/\s+/g, " ").trim() });
          onChunk(chunk);
        }, (reason) => {
          push({ kind: "close", label, baud: currentBaud, text: reason || "closed" });
          onClose(reason);
        });
      } catch (error) {
        noteCameraError(`${label} start`, error);
        throw error;
      }
    },
    async close() {
      push({ kind: "close", label, baud: currentBaud });
      try {
        await port.close();
      } catch (error) {
        noteCameraError(`${label} close`, error);
        throw error;
      }
    },
  };
  if (port.setBaud) {
    traced.setBaud = async (next) => {
      currentBaud = next;
      push({ kind: "baud", label, baud: next });
      try {
        await port.setBaud?.(next);
      } catch (error) {
        noteCameraError(`${label} baud`, error);
        throw error;
      }
    };
  }
  if (port.setSignals) {
    traced.setSignals = (signals) => port.setSignals!(signals);
  }
  return traced;
}

export async function withCameraTimeout<T>(label: string, timeoutMs: number, work: Promise<T>): Promise<T> {
  let timer = 0;
  try {
    return await Promise.race([
      work,
      new Promise<T>((_, reject) => {
        timer = globalThis.setTimeout(() => reject(new Error(`${label} timed out after ${timeoutMs} ms.`)), timeoutMs) as unknown as number;
      }),
    ]);
  } catch (error) {
    noteCameraError(label, error);
    throw error;
  } finally {
    globalThis.clearTimeout(timer);
  }
}
