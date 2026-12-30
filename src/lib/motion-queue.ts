export class MotionDiscarded extends Error {
  constructor(message = "Move discarded") {
    super(message);
    this.name = "MotionDiscarded";
  }
}

/**
 * One queue for every arm move. A task reads the tracked pose when it actually
 * runs, so rapid taps cannot reuse a stale target. Stop, Home, and a dropped
 * link call discard() so moves that have not started are never sent later.
 */
export class MotionQueue {
  private tail: Promise<void> = Promise.resolve();
  private generation = 0;
  private depth = 0;

  get busy(): boolean {
    return this.depth > 0;
  }

  alive(token: number): boolean {
    return token === this.generation;
  }

  discard(): void {
    this.generation += 1;
  }

  /** Resolves after the task that is running now has left the queue. */
  whenIdle(): Promise<void> {
    return this.tail;
  }

  run<T>(task: (token: number) => Promise<T>): Promise<T> {
    const token = this.generation;
    const run = this.tail.then(async () => {
      if (token !== this.generation) throw new MotionDiscarded();
      this.depth += 1;
      try {
        return await task(token);
      } finally {
        this.depth -= 1;
      }
    });
    this.tail = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }
}

/** True when a motion line cannot be reinterpreted as a relative step. */
export function motionLineIsAbsolute(line: string, absoluteMode: boolean): boolean {
  const text = line.trim();
  if (/^G91\b/i.test(text)) return false;
  if (/^G90\b/i.test(text)) return true;
  if (!/^G0?1\b/i.test(text) && !/^G0\b/i.test(text)) return true;
  return absoluteMode;
}

export function isMotionLine(line: string): boolean {
  return /^(G0|G00|G1|G01)\b/i.test(line.trim());
}

/**
 * App motion stays in absolute mode. A G91, or a G0/G1 while relative mode is
 * on, can turn a jog step into a move toward the origin.
 */
export function assertAbsoluteMotionLine(line: string, absoluteMode: boolean): void {
  const text = line.trim();
  if (/^G91\b/i.test(text) || (isMotionLine(text) && !absoluteMode)) {
    throw new Error("Relative mode is blocked. Moves use absolute targets.");
  }
}
