import { originalBackupHash, type OriginalStockBackup } from "./camera-backup";

/** Owner camera stock state recorded before any bridge write. boot.py bytes were not retained. */
export const OWNER_STOCK_LISTING = [
  "freq.conf",
  "RobotData.json",
  "HuenitDatainfo.json",
  "RobotDatainfo.json",
  "boot.py",
  "model_info.json",
  "camOption.json",
] as const;

export function bundledOwnerOriginal(root = "/flash"): OriginalStockBackup {
  const backup: OriginalStockBackup = {
    root,
    savedAt: "2026-12-31T20:57:25.000Z",
    hadMain: false,
    mainText: "",
    bootText: "",
    files: OWNER_STOCK_LISTING.map((name) => ({ path: `${root}/${name}`, text: "" })),
    hash: "",
  };
  backup.hash = originalBackupHash(backup);
  return backup;
}
