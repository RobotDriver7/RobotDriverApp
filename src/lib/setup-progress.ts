import type { SetupStep } from "./setup-assistant";

export interface SetupProgress {
  percent: number;
  step: number;
  total: number;
  label: string;
}

/** Progress text that sits inside the bar, for example "62% · Step 3/6". */
export function formatSetupProgress(percent: number, step: number, total: number): string {
  const safeTotal = Math.max(1, total);
  const safeStep = Math.min(safeTotal, Math.max(1, step));
  const safePercent = Math.max(0, Math.min(100, Math.round(percent)));
  return `${safePercent}% · Step ${safeStep}/${safeTotal}`;
}

const STEP_WEIGHT: Record<string, number> = {
  open: 8,
  repl: 8,
  version: 6,
  backup: 8,
  install: 22,
  verify: 8,
  wait: 18,
  countdown: 8,
  frame: 8,
  done: 6,
  connect: 10,
  work: 70,
};

function stepWeight(step: SetupStep): number {
  return STEP_WEIGHT[step.id] ?? 8;
}

export function setupProgress(steps: readonly SetupStep[], part?: { done: number; total: number } | null): SetupProgress {
  const total = Math.max(1, steps.length);
  const done = steps.filter((step) => step.state === "done").length;
  const activeIndex = steps.findIndex((step) => step.state === "active" || step.state === "fail");
  const failed = steps.some((step) => step.state === "fail");
  const finished = steps.length > 0 && steps.every((step) => step.state === "done");
  const step = finished ? total : activeIndex >= 0 ? activeIndex + 1 : Math.min(total, done + 1);
  const weight = steps.reduce((sum, item) => sum + stepWeight(item), 0) || 1;
  let filled = 0;
  for (const item of steps) {
    if (item.state === "done") filled += stepWeight(item);
  }
  const active = activeIndex >= 0 ? steps[activeIndex] : null;
  if (!finished && active && active.state !== "done") {
    const portion = part && part.total > 0 ? Math.max(0, Math.min(1, part.done / part.total)) : 0.2;
    filled += stepWeight(active) * portion;
  }
  let fraction = finished ? 1 : filled / weight;
  if (failed && fraction >= 1) fraction = 0.99;
  const percent = Math.max(0, Math.min(100, Math.round(fraction * 100)));
  return { percent, step, total, label: formatSetupProgress(percent, step, total) };
}

/** Keep one progress value for the chip and the installer sheet. Retries do not lower it. */
export function holdSetupProgress(previous: number, next: number): number {
  return Math.max(previous, Math.min(100, Math.round(next)));
}

/** File writes report "part 3 of 10". Use that to fill the current step. */
export function parsePartProgress(text: string): { done: number; total: number } | null {
  const match = text.match(/part\s+(\d+)\s+of\s+(\d+)/i);
  if (!match) return null;
  const done = Number(match[1]);
  const total = Number(match[2]);
  if (!Number.isFinite(done) || !Number.isFinite(total) || total <= 0) return null;
  return { done, total };
}

export function shortSetupLine(text: string): string {
  const line = text.replace(/\s+/g, " ").trim();
  if (line.length <= 72) return line;
  return `${line.slice(0, 69).trim()}…`;
}
