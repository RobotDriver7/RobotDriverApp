export type PowerScale = "percent" | "pwm255" | "s1000";
/** Official HUENIT LAB command. Marlin M3/M5 is an advanced fallback only. */
export type LaserDialect = "huenit" | "marlin";

export interface LaserState {
  on: boolean;
  /** Normalized 0..1. */
  power: number;
  rawS: number;
  mode: "off" | "constant" | "dynamic" | "inline";
  inlinePower: number;
}

let dialect: LaserDialect = "huenit";
let marlinScale: PowerScale = "s1000";

export function setLaserDialect(next: LaserDialect, scale: PowerScale = marlinScale): void {
  dialect = next;
  marlinScale = scale;
}

export function laserDialect(): LaserDialect {
  return dialect;
}

export function emptyLaser(): LaserState {
  return { on: false, power: 0, rawS: 0, mode: "off", inlinePower: 0 };
}

export function scaleMax(scale: PowerScale): number {
  if (scale === "percent") return 100;
  if (scale === "s1000") return 1000;
  return 255;
}

export function normalizePower(rawS: number, scale: PowerScale): number {
  if (!Number.isFinite(rawS) || rawS <= 0) return 0;
  return Math.min(1, rawS / scaleMax(scale));
}

export function powerToS(power01: number, scale: PowerScale): number {
  const clamped = Math.min(1, Math.max(0, power01));
  return Math.round(clamped * scaleMax(scale));
}

/** Official LAB writes S as 10 times the power percent, so 100% is S1000. */
export function huenitPowerS(power01: number): number {
  return Math.round(Math.min(1, Math.max(0, power01)) * 1000);
}

function word(command: string): string {
  const match = command.trim().match(/^([GMT]\d+(?:\.\d+)?)/i);
  return match?.[1]?.toUpperCase() ?? "";
}

function param(command: string, letter: string): number | null {
  const match = command.match(new RegExp(`${letter}\\s*(-?\\d+(?:\\.\\d+)?)`, "i"));
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isFinite(value) ? value : null;
}

export function commandTurnsLaserOn(command: string): boolean {
  const code = word(command);
  if (code === "M1601") {
    const s = param(command, "S");
    return s !== null && s > 0;
  }
  if (code === "M3" || code === "M03" || code === "M4" || code === "M04") {
    const s = param(command, "S");
    const o = param(command, "O");
    if (s === 0 || o === 0) return false;
    return true;
  }
  if (code === "M106" && (param(command, "S") ?? 0) > 0) return true;
  const s = param(command, "S");
  if ((code === "G1" || code === "G01" || code === "G2" || code === "G02" || code === "G3" || code === "G03") && s !== null && s > 0) {
    return true;
  }
  return false;
}

export function fileUsesLaser(commands: readonly { command: string }[]): boolean {
  return commands.some(
    (item) =>
      commandTurnsLaserOn(item.command) ||
      /^M5\b/i.test(item.command) ||
      /^M05\b/i.test(item.command) ||
      /^M1601\b/i.test(item.command),
  );
}

/** Apply one command to the simulated laser state. */
export function applyLaserCommand(state: LaserState, command: string, scale: PowerScale = marlinScale): LaserState {
  const code = word(command);
  const next = { ...state };
  const s = param(command, "S");
  const o = param(command, "O");
  const inline = /\bI\b/i.test(command) || /\bI\d/.test(command);

  if (code === "M1601") {
    const raw = s ?? 0;
    if (raw <= 0) {
      next.on = false;
      next.power = 0;
      next.rawS = raw;
      next.mode = "off";
      next.inlinePower = 0;
      return next;
    }
    next.mode = "constant";
    next.rawS = raw;
    next.power = Math.min(1, raw / 1000);
    next.on = true;
    return next;
  }

  if (code === "M5" || code === "M05" || code === "M107") {
    next.on = false;
    next.power = 0;
    next.rawS = 0;
    if (!inline) next.mode = "off";
    next.inlinePower = 0;
    return next;
  }

  if (code === "M3" || code === "M03" || code === "M4" || code === "M04") {
    const dynamic = code === "M4" || code === "M04";
    if (inline) {
      next.mode = "inline";
      next.on = false;
      next.power = 0;
      next.rawS = s ?? 0;
      next.inlinePower = s !== null ? normalizePower(s, scale) : 0;
      return next;
    }
    const raw = o !== null ? o : s !== null ? s : scale === "percent" ? 80 : Math.round(0.8 * scaleMax(scale));
    const power = o !== null ? Math.min(1, Math.max(0, o / 255)) : normalizePower(raw, scale);
    next.mode = dynamic ? "dynamic" : "constant";
    next.rawS = raw;
    next.power = power;
    next.on = power > 0;
    return next;
  }

  if (code === "M106") {
    const raw = s ?? 255;
    next.mode = "constant";
    next.rawS = raw;
    next.power = Math.min(1, Math.max(0, raw / 255));
    next.on = next.power > 0;
    return next;
  }

  if (code === "G0" || code === "G00") {
    if (next.mode === "inline") {
      next.on = false;
      next.power = 0;
      next.inlinePower = 0;
    }
    return next;
  }

  if (code === "G1" || code === "G01" || code === "G2" || code === "G02" || code === "G3" || code === "G03") {
    if (s !== null) {
      next.inlinePower = normalizePower(s, scale);
      next.rawS = s;
      if (next.mode === "inline" || next.mode === "off") {
        next.mode = next.mode === "off" ? "inline" : next.mode;
        next.power = next.inlinePower;
        next.on = next.power > 0;
      }
    } else if (next.mode === "inline") {
      next.power = next.inlinePower;
      next.on = next.power > 0;
    }
    return next;
  }

  return next;
}

export function laserOnCommand(power01: number, scale: PowerScale = marlinScale): string {
  if (dialect === "marlin") return `M3 S${powerToS(power01, scale)}`;
  return `M1601 S${huenitPowerS(power01)}`;
}

export function laserOffCommand(): string {
  return dialect === "marlin" ? "M5" : "M1601 S0";
}

/** Official LAB sends these around a laser job and for the low-power guide beam. */
export const LASER_ARM_COMMAND = "M1601 S-1";
export const LASER_DISARM_COMMAND = "M1601 S-2";
export const LASER_GUIDE_COMMAND = "M1601 S50";
export const LASER_OFF_COMMAND = "M1601 S0";

export function laserOffCommands(): string[] {
  if (dialect === "marlin") return ["M5"];
  return ["M1601 S0", "M1601 S-2"];
}

/**
 * Official LAB generates M3/M5 internally, then rewrites them for a laser job.
 * Do the same when the HUENIT dialect is selected.
 */
export function rewriteLaserGcode(source: string, powerPercent: number): string {
  if (dialect === "marlin") return source;
  const power = Math.max(1, Math.min(100, powerPercent));
  return source
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (/^M3\b/i.test(trimmed) || /^M03\b/i.test(trimmed)) return `M1601 S${Math.round(power * 10)}`;
      if (/^M5\b/i.test(trimmed) || /^M05\b/i.test(trimmed)) return "M1601 S0";
      return line;
    })
    .join("\n");
}
