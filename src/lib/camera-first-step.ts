export interface CameraFirstStepHit {
  version: number | null;
  baud: number;
  line: string;
}

export type CameraFirstStepResult =
  | { kind: "script"; hit: CameraFirstStepHit }
  | { kind: "repl" }
  | { kind: "none"; detail: string };

/**
 * Open is done by the caller. Probe the running script first, then the stock REPL.
 * Each side is retried before setup gives up. No Standby prompt belongs in this step.
 */
export async function runCameraFirstStep(options: {
  probe: (attempt: number) => Promise<CameraFirstStepHit | null>;
  repl: (attempt: number) => Promise<boolean>;
  attempts?: number;
  onLog?: (line: string) => void;
}): Promise<CameraFirstStepResult> {
  const attempts = options.attempts ?? 3;
  const log = options.onLog ?? (() => undefined);
  let detail = "The camera did not answer the script probe or the stock REPL.";
  for (let attempt = 1; attempt <= attempts; attempt++) {
    log(`First step probe attempt ${attempt} of ${attempts}`);
    try {
      const hit = await options.probe(attempt);
      if (hit) {
        log(`First step probe heard ${hit.line} at ${hit.baud}`);
        return { kind: "script", hit };
      }
      log(`First step probe attempt ${attempt} heard no script`);
    } catch (error) {
      detail = error instanceof Error ? error.message : "probe failed";
      log(`First step probe attempt ${attempt} failed: ${detail}`);
    }
  }
  for (let attempt = 1; attempt <= attempts; attempt++) {
    log(`First step REPL attempt ${attempt} of ${attempts} at 115200`);
    try {
      if (await options.repl(attempt)) {
        log(`First step REPL ready on attempt ${attempt}`);
        return { kind: "repl" };
      }
      log(`First step REPL attempt ${attempt} did not answer`);
    } catch (error) {
      detail = error instanceof Error ? error.message : "REPL failed";
      log(`First step REPL attempt ${attempt} failed: ${detail}`);
    }
  }
  return { kind: "none", detail };
}
