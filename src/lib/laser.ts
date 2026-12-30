export type PowerScale = "percent" | "pwm255" | "s1000";

export interface LaserState {
  on: boolean;
  /** Normalized 0..1. */
  power: number;
  rawS: number;
  mode: "off" | "constant" | "dynamic" | "inline";
  inlinePower: number;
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
  if (code === "M3" || code === "M03" || code === "M4" || code === "M04") {
    const s = param(command, "S");
    const o = param(command, "O");
    if (s === 0 || o === 0) return false;
    return true;
  }
  if ((code === "M106") && (param(command, "S") ?? 0) > 0) return true;
  const s = param(command, "S");
  if ((code === "G1" || code === "G01" || code === "G2" || code === "G02" || code === "G3" || code === "G03") && s !== null && s > 0) {
    return true;
  }
  return false;
}

export function fileUsesLaser(commands: readonly { command: string }[]): boolean {
  return commands.some((item) => commandTurnsLaserOn(item.command) || /^M5\b/i.test(item.command) || /^M05\b/i.test(item.command));
}

/** Apply one command to the simulated laser state. */
export function applyLaserCommand(state: LaserState, command: string, scale: PowerScale): LaserState {
  const code = word(command);
  const next = { ...state };
  const s = param(command, "S");
  const o = param(command, "O");
  const inline = /\bI\b/i.test(command) || /\bI\d/.test(command);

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

export function laserOnCommand(power01: number, scale: PowerScale): string {
  return `M3 S${powerToS(power01, scale)}`;
}

export const LASER_OFF_COMMAND = "M5";
