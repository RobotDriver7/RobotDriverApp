/** Marker that tells backup and restore this boot.py carries the RobotDriver append. */
export const CAMERA_BOOT_APPEND_MARK = "RobotDriver camera boot";

/**
 * Append the delayed launcher to the saved stock boot.py.
 * The stock text stays first and unchanged.
 */
/** True when the live boot.py lost the delayed launcher or a stale pending flag is still set. */
export function cameraBootNeedsHeal(bootText: string, pending: boolean): boolean {
  const text = bootText.trimStart();
  return pending
    || !text.startsWith("# " + CAMERA_BOOT_APPEND_MARK)
    || text.includes("start_new_thread")
    || !text.includes("MaixPy runs boot.py, then main.py");
}

export function cameraBootWithAutoLaunch(stockBoot: string, append: string): string {
  const stock = stockBoot.replace(/\s+$/, "");
  const body = append.replace(/^\s+/, "");
  if (!body.includes(CAMERA_BOOT_APPEND_MARK)) {
    throw new Error("The delayed camera launcher is missing its marker.");
  }
  // Stock HUENIT boot can stay in its own loop, so the launcher starts first.
  return `${body}\n\n${stock}\n`;
}
