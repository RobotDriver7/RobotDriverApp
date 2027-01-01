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

export function setupProgress(steps: readonly SetupStep[], part?: { done: number; total: number } | null): SetupProgress {
  const total = Math.max(1, steps.length);
  const done = steps.filter((step) => step.state === "done").length;
  const activeIndex = steps.findIndex((step) => step.state === "active" || step.state === "fail");
  const failed = steps.some((step) => step.state === "fail");
  const finished = steps.length > 0 && steps.every((step) => step.state === "done");
  const step = finished ? total : activeIndex >= 0 ? activeIndex + 1 : Math.min(total, done + 1);
  let fraction = done / total;
  if (!finished && part && part.total > 0) {
    fraction = (done + Math.max(0, Math.min(1, part.done / part.total))) / total;
  } else if (!finished && activeIndex >= 0) {
    fraction = (done + 0.35) / total;
  }
  if (finished) fraction = 1;
  if (failed && fraction >= 1) fraction = 0.99;
  const percent = Math.max(0, Math.min(100, Math.round(fraction * 100)));
  return { percent, step, total, label: formatSetupProgress(percent, step, total) };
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
