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
    || !text.includes("launch-auto-nothread")
    || !text.includes("CAMSTART")
    || !text.includes("launch-auto-retry")
    || text.includes("Stay on stock home this boot")
    || !text.includes("launch-auto-button")
    || !text.includes("_rd_button_down")
    || !text.includes("seen_up")
    || text.includes("sys.exit()")
    || text.includes("Firmware then runs main.py");
}

/** MaixPy runs boot.py at power-on when that file still has text. */
export function cameraBootCanStart(bootText: string): boolean {
  return !!bootText.trim();
}

/** Installed boot keeps the saved stock text after the delayed launcher. */
export function cameraBootKeepsStock(liveBoot: string, stockBoot: string): boolean {
  const stock = stockBoot.replace(/\s+$/, "");
  return !!liveBoot && !!stock && liveBoot.includes(CAMERA_BOOT_APPEND_MARK) && liveBoot.includes(stock);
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
  // runs /flash/main.py. A failed start retries. CAMSTART can start it later.
  return `${body}\n\n${stock}\n`;
}
