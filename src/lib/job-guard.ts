import { parseGcode, type GcodeCommand } from "./gcode";

export const INTERRUPT_KEY = "huenit-interrupt";
export const INTERRUPT_COMMANDS_KEY = "huenit-interrupt-commands";
const MAX_SAVED_COMMAND_CHARS = 1_500_000;
/** Long laser-on moves are split so a stop can take effect before the whole span finishes. */
export const MAX_LASER_MOVE_MM = 4;

export type InterruptKind = "burn" | "frame" | "jog" | "pointer" | "camera" | "calibration";
export type InterruptReason = "hidden" | "freeze" | "pagehide" | "reload" | "bluetooth";

export interface InterruptRecord {
  kind: InterruptKind;
  reason: InterruptReason;
  sent: number;
  total: number;
  percent: number;
  pose: { x: number; y: number; z: number };
  laserOffSent: boolean;
  stopSent: boolean;
  at: number;
}

export interface ResumePlan {
  startIndex: number;
  x: number;
  y: number;
  z: number;
}

function axis(command: string, letter: string): number | null {
  const match = new RegExp(`${letter}(-?\\d*\\.?\\d+)`, "i").exec(command);
  return match ? Number(match[1]) : null;
}

function laserOnAfter(command: string, laserOn: boolean): boolean {
  const upper = command.trim().toUpperCase();
  if (/^M5\b/.test(upper) || /^M1601\s+S0\b/.test(upper) || /^M1601\s+S-/.test(upper)) return false;
  const power = /^M1601\s+S(-?\d+(?:\.\d+)?)/.exec(upper) ?? /^M3\b.*?S(-?\d+(?:\.\d+)?)/.exec(upper);
  if (power) return Number(power[1]) > 0;
  if (/^M3\b/.test(upper)) return true;
  return laserOn;
}

export function splitLongLaserMoves(commands: readonly GcodeCommand[], maxMm = MAX_LASER_MOVE_MM): GcodeCommand[] {
  const out: string[] = [];
  let x = 0;
  let y = 0;
  let z = 0;
  let known = false;
  let laserOn = false;
  let absolute = true;
  for (const item of commands) {
    const command = item.command.trim();
    if (/^G90\b/i.test(command)) absolute = true;
    if (/^G91\b/i.test(command)) absolute = false;
    laserOn = laserOnAfter(command, laserOn);
    const motion = /^(G0|G00|G1|G01)\b/i.test(command);
    if (!motion) {
      out.push(command);
      continue;
    }
    const nx = axis(command, "X");
    const ny = axis(command, "Y");
    const nz = axis(command, "Z");
    const tx = nx == null ? x : absolute ? nx : x + nx;
    const ty = ny == null ? y : absolute ? ny : y + ny;
    const tz = nz == null ? z : absolute ? nz : z + nz;
    const dist = known ? Math.hypot(tx - x, ty - y, tz - z) : 0;
    const feed = axis(command, "F");
    const rapid = /^G0/i.test(command);
    if (!laserOn || rapid || !known || dist <= maxMm) {
      out.push(command);
    } else {
      const steps = Math.ceil(dist / maxMm);
      for (let step = 1; step <= steps; step++) {
        const t = step / steps;
        const px = x + (tx - x) * t;
        const py = y + (ty - y) * t;
        const pz = z + (tz - z) * t;
        const feedText = feed != null ? ` F${feed}` : "";
        out.push(`G1 X${px.toFixed(2)} Y${py.toFixed(2)} Z${pz.toFixed(2)}${feedText}`);
      }
    }
    x = tx;
    y = ty;
    z = tz;
    known = true;
  }
  return parseGcode(out.join("\n")).commands;
}

/** Last laser-off point at or before the completed line, so a resume never starts mid-burn. */
export function safeResumePlan(commands: readonly GcodeCommand[], completed: number): ResumePlan | null {
  if (completed <= 0 || completed >= commands.length) return null;
  let x = 0;
  let y = 180;
  let z = 0;
  let laserOn = false;
  let safe: ResumePlan | null = null;
  const limit = Math.min(completed, commands.length);
  for (let i = 0; i < limit; i++) {
    const command = commands[i]!.command;
    laserOn = laserOnAfter(command, laserOn);
    const nx = axis(command, "X");
    const ny = axis(command, "Y");
    const nz = axis(command, "Z");
    if (nx != null) x = nx;
    if (ny != null) y = ny;
    if (nz != null) z = nz;
    if (!laserOn) safe = { startIndex: i + 1, x, y, z };
  }
  if (!safe || safe.startIndex >= commands.length) return null;
  return safe;
}

export function interruptSummary(record: InterruptRecord): string {
  const what = record.kind === "burn" ? "burn"
    : record.kind === "frame" ? "frame trace"
    : record.kind === "jog" ? "jog"
    : record.kind === "pointer" ? "pointer calibration"
    : record.kind === "camera" ? "camera-run job"
    : "calibration";
  const lines = record.total > 0 ? ` ${record.sent} of ${record.total} lines, ${record.percent}%.` : "";
  const pose = ` Last position X${record.pose.x.toFixed(2)} Y${record.pose.y.toFixed(2)} Z${record.pose.z.toFixed(2)}.`;
  const drop = record.reason === "bluetooth" ? " Bluetooth dropped." : "";
  const stop = record.laserOffSent && record.stopSent
    ? " The laser was commanded off and the arm was commanded to stop."
    : " The page tried to turn the laser off and stop the arm.";
  return `The ${what} was interrupted.${drop}${lines}${pose}${stop} Nothing will move until you choose the next step.`;
}

export function saveInterrupt(storage: Pick<Storage, "setItem">, record: InterruptRecord): void {
  storage.setItem(INTERRUPT_KEY, JSON.stringify(record));
}

export function loadInterrupt(storage: Pick<Storage, "getItem">): InterruptRecord | null {
  try {
    const raw = storage.getItem(INTERRUPT_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as InterruptRecord;
    if (!value || typeof value.kind !== "string" || typeof value.sent !== "number") return null;
    return value;
  } catch {
    return null;
  }
}

export function clearInterrupt(storage: Pick<Storage, "removeItem">): void {
  storage.removeItem(INTERRUPT_KEY);
  storage.removeItem(INTERRUPT_COMMANDS_KEY);
}

export function saveInterruptCommands(storage: Pick<Storage, "setItem" | "removeItem">, commands: readonly string[]): boolean {
  const text = commands.join("\n");
  if (!text || text.length > MAX_SAVED_COMMAND_CHARS) {
    storage.removeItem(INTERRUPT_COMMANDS_KEY);
    return false;
  }
  storage.setItem(INTERRUPT_COMMANDS_KEY, text);
  return true;
}

export function loadInterruptCommands(storage: Pick<Storage, "getItem">): string[] {
  const raw = storage.getItem(INTERRUPT_COMMANDS_KEY);
  if (!raw) return [];
  return raw.split("\n").map((line) => line.trim()).filter(Boolean);
}

export class ScreenWakeLock {
  private sentinel: { release: () => Promise<void> } | null = null;
  private wanted = false;

  constructor(
    private readonly request: () => Promise<{ release: () => Promise<void> } | null> = defaultWakeLockRequest,
  ) {}

  get holding(): boolean {
    return this.sentinel != null;
  }

  async setWanted(wanted: boolean): Promise<void> {
    this.wanted = wanted;
    if (!wanted) {
      await this.release();
      return;
    }
    await this.acquire();
  }

  async reacquireIfWanted(): Promise<void> {
    if (this.wanted) await this.acquire();
  }

  private async acquire(): Promise<void> {
    if (this.sentinel) return;
    try {
      const sentinel = await this.request();
      if (!sentinel) {
        this.sentinel = null;
        return;
      }
      this.sentinel = sentinel;
      const releasable = sentinel as { release: () => Promise<void>; addEventListener?: (type: "release", listener: () => void) => void };
      releasable.addEventListener?.("release", () => {
        if (this.sentinel === sentinel) this.sentinel = null;
        if (this.wanted) void this.acquire();
      });
    } catch {
      this.sentinel = null;
    }
  }

  private async release(): Promise<void> {
    const current = this.sentinel;
    this.sentinel = null;
    if (!current) return;
    try {
      await current.release();
    } catch {
      /* The browser may already have dropped the lock. */
    }
  }
}

async function defaultWakeLockRequest(): Promise<{ release: () => Promise<void> } | null> {
  const wakeLock = (navigator as Navigator & { wakeLock?: { request: (type: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock;
  if (!wakeLock) return null;
  return wakeLock.request("screen");
}
