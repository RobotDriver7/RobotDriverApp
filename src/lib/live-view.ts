/** A live camera is paused when frames stop for more than 3 seconds. A frozen frame is held on purpose. */
export const LIVE_STALL_MS = 3000;

export function liveCameraPaused(input: {
  running: boolean;
  frozen: boolean;
  lastFrameAt: number;
  now: number;
  stallMs?: number;
}): boolean {
  if (!input.running || input.frozen || input.lastFrameAt <= 0) return false;
  return input.now - input.lastFrameAt > (input.stallMs ?? LIVE_STALL_MS);
}
