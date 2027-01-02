/** Marker on the RobotDriver boot file that starts the camera at power-up. */
export const CAMERA_BOOT_APPEND_MARK = "RobotDriver camera boot";

/** Leftover HUENIT boot module name. Install removes it and does not write it again. */
export const CAMERA_HUENIT_BOOT_NAME = "_boot_huenitOS.py";

/** True when boot.py will not start RobotDriver on the next power-up. */
export function cameraBootNeedsHeal(bootText: string, pending: boolean, _huenitBoot = ""): boolean {
  const text = bootText.trim();
  return pending
    || !text.includes(CAMERA_BOOT_APPEND_MARK)
    || !text.includes("main.py");
}

/** MaixPy can still run a boot.py that has text. */
export function cameraBootCanStart(bootText: string): boolean {
  return !!bootText.trim();
}

/** True when boot.py is the RobotDriver power-up launcher. */
export function cameraBootKeepsStock(liveBoot: string, stockBoot: string): boolean {
  return cameraBootStartsRobotDriver(liveBoot) && !!stockBoot.trim();
}

export function cameraBootStartsRobotDriver(bootText: string): boolean {
  return bootText.includes(CAMERA_BOOT_APPEND_MARK) && bootText.includes("main.py");
}

/** Older installs appended a delayed launcher after the stock boot text. */
export function cameraBootWithAutoLaunch(stockBoot: string, append: string): string {
  const stock = stockBoot.replace(/\s+$/, "");
  const body = append.replace(/^\s+/, "");
  if (!body.includes(CAMERA_BOOT_APPEND_MARK)) {
    throw new Error("The delayed camera launcher is missing its marker.");
  }
  if (!stock.trim()) {
    throw new Error("The saved stock boot.py is missing.");
  }
  return `${body}\n\n${stock}\n`;
}
