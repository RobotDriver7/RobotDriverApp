/** Marker that tells backup and restore this boot.py carries the RobotDriver append. */
export const CAMERA_BOOT_APPEND_MARK = "RobotDriver camera boot";

/**
 * Append the delayed launcher to the saved stock boot.py.
 * The stock text stays first and unchanged.
 */
export function cameraBootWithAutoLaunch(stockBoot: string, append: string): string {
  const stock = stockBoot.replace(/\s+$/, "");
  const body = append.replace(/^\s+/, "");
  if (!body.includes(CAMERA_BOOT_APPEND_MARK)) {
    throw new Error("The delayed camera launcher is missing its marker.");
  }
  return `${stock}\n\n${body}`;
}
