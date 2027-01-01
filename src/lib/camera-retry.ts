/** Retry a camera install a fixed number of times, then throw one clear error. */
export async function retryCameraInstall<T>(
  run: (attempt: number) => Promise<T>,
  attempts = 3,
  onAttempt?: (attempt: number, attempts: number) => void,
): Promise<T> {
  let last: unknown;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    onAttempt?.(attempt, attempts);
    try {
      return await run(attempt);
    } catch (error) {
      last = error;
    }
  }
  const detail = last instanceof Error ? last.message : "install failed";
  throw new Error(`Camera install failed after ${attempts} attempts. ${detail}`);
}
