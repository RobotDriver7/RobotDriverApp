import { isMotionCommand } from "./gcode";

export interface TimeEstimate {
  seconds: number;
  moves: number;
  burns: number;
}

function axis(command: string, letter: string): number | null {
  const match = command.match(new RegExp(`(?:^|\\s)${letter}\\s*(-?\\d*\\.?\\d+)`, "i"));
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isFinite(value) ? value : null;
}

/** Rough job time from path length and feed. Ack overhead is included as a small per-line cost. */
export function estimateJobSeconds(
  commands: readonly { command: string }[],
  start = { x: 0, y: 180, z: 0 },
): TimeEstimate {
  let x = start.x;
  let y = start.y;
  let z = start.z;
  let feed = 2400;
  let absolute = true;
  let seconds = 0;
  let moves = 0;
  let burns = 0;
  let laserOn = false;
  for (const item of commands) {
    const command = item.command;
    seconds += 0.04;
    if (/^G90\b/i.test(command)) absolute = true;
    if (/^G91\b/i.test(command)) absolute = false;
    if (/^M1601\s+S(-?\d+)/i.test(command)) {
      const s = Number(command.match(/S(-?\d+)/i)?.[1] ?? 0);
      laserOn = s > 0;
    }
    if (/^M3\b/i.test(command) || /^M03\b/i.test(command)) laserOn = true;
    if (/^M5\b/i.test(command) || /^M05\b/i.test(command) || /^M1601\s+S0\b/i.test(command)) laserOn = false;
    const nextFeed = axis(command, "F");
    if (nextFeed !== null && nextFeed > 0) feed = nextFeed;
    if (!isMotionCommand(command) && !/^G0?0\b/i.test(command) && !/^G0?1\b/i.test(command)) continue;
    const nx = axis(command, "X");
    const ny = axis(command, "Y");
    const nz = axis(command, "Z");
    const tx = nx === null ? x : absolute ? nx : x + nx;
    const ty = ny === null ? y : absolute ? ny : y + ny;
    const tz = nz === null ? z : absolute ? nz : z + nz;
    const dist = Math.hypot(tx - x, ty - y, tz - z);
    const speed = Math.max(1, feed);
    seconds += (dist / speed) * 60;
    moves += 1;
    if (laserOn && /^G0?1\b/i.test(command)) burns += 1;
    x = tx;
    y = ty;
    z = tz;
  }
  return { seconds, moves, burns };
}

export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  if (m <= 0) return `${s}s`;
  return `${m}m ${s.toString().padStart(2, "0")}s`;
}
