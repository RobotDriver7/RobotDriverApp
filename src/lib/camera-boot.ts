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
    || !text.includes("start_new_thread")
    || !text.includes("time.sleep(12)")
    || text.includes("sys.exit()")
    || text.includes("Firmware then runs main.py");
}

export function cameraBootWithAutoLaunch(stockBoot: string, append: string): string {
  const stock = stockBoot.replace(/\s+$/, "");
  const body = append.replace(/^\s+/, "");
  if (!body.includes(CAMERA_BOOT_APPEND_MARK)) {
    throw new Error("The delayed camera launcher is missing its marker.");
  }
  if (!stock.trim()) {
    throw new Error("The saved stock boot.py is missing.");
  }
  // The launcher returns at once so stock HUENIT can load. After 12 seconds it
  // runs /flash/main.py, the same file the unlabeled-button hold starts.
  return `${body}\n\n${stock}\n`;
}
