const INSTALL_KEY = "robotdriver-install-id";
const NAME_KEY = "robotdriver-device-name";
const OPT_KEY = "robotdriver-diag-opt-in";
const QUEUE_KEY = "robotdriver-diag-queue";
const PUBLISHED = "https://robotdriver.apps.grok.bot/api/diag";

export interface TelemetryEvent {
  t: number;
  kind: "error" | "crash" | "diag" | "camera" | "usage";
  text: string;
  data?: Record<string, string | number>;
}

function storage(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

export function diagnosticsEnabled(): boolean {
  return storage()?.getItem(OPT_KEY) === "1";
}

export function setDiagnosticsEnabled(on: boolean): void {
  storage()?.setItem(OPT_KEY, on ? "1" : "0");
}

export function deviceName(): string {
  return storage()?.getItem(NAME_KEY) || "";
}

export function setDeviceName(name: string): void {
  storage()?.setItem(NAME_KEY, name.trim().slice(0, 40));
}

export function installId(): string {
  const store = storage();
  const existing = store?.getItem(INSTALL_KEY);
  if (existing) return existing;
  const created = crypto.randomUUID();
  store?.setItem(INSTALL_KEY, created);
  return created;
}

function endpoint(): string {
  const local = location.hostname === "127.0.0.1" || (location.hostname === "localhost" && location.port !== "");
  if (local || location.hostname === "robotdriver.apps.grok.bot") return "/api/diag";
  return PUBLISHED;
}

function readQueue(): TelemetryEvent[] {
  try {
    const parsed = JSON.parse(storage()?.getItem(QUEUE_KEY) || "[]") as unknown;
    return Array.isArray(parsed) ? parsed.slice(-200) as TelemetryEvent[] : [];
  } catch {
    return [];
  }
}

function writeQueue(events: TelemetryEvent[]): void {
  storage()?.setItem(QUEUE_KEY, JSON.stringify(events.slice(-200)));
}

export function noteTelemetry(kind: TelemetryEvent["kind"], text: string, data?: Record<string, string | number>): void {
  if (!diagnosticsEnabled()) return;
  const clean = text.replace(/data:image[^ ]*/gi, "[removed]").slice(0, 2000);
  if (/camera frame|image\/jpeg/i.test(clean) && kind !== "camera") return;
  const queue = readQueue();
  queue.push({ t: Date.now(), kind, text: clean, data });
  writeQueue(queue);
  if (kind === "error" || kind === "crash") void flushTelemetry();
}

export async function flushTelemetry(): Promise<boolean> {
  if (!diagnosticsEnabled()) return false;
  const queue = readQueue();
  if (!queue.length) return true;
  const batch = queue.slice(0, 40);
  try {
    const response = await fetch(endpoint(), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ installId: installId(), deviceName: deviceName(), events: batch }),
    });
    if (!response.ok) return false;
    writeQueue(queue.slice(batch.length));
    return true;
  } catch {
    return false;
  }
}

export function startTelemetry(): void {
  installId();
  window.setInterval(() => { void flushTelemetry(); }, 30_000);
  window.addEventListener("pagehide", () => { void flushTelemetry(); });
  window.addEventListener("error", (event) => {
    noteTelemetry("crash", event.message || "Script error");
  });
  window.addEventListener("unhandledrejection", (event) => {
    const reason = event.reason instanceof Error ? event.reason.message : "Unhandled rejection";
    noteTelemetry("crash", reason);
  });
  noteTelemetry("usage", "app open", { screen: "start" });
}
