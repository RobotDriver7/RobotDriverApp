import { fnv1a } from "./camera-repl";

/** Write-once original stock backup. Later installs must never replace this. */
export const CAMERA_ORIGINAL_KEY = "huenit-camera-original-stock";
export const CAMERA_ORIGINAL_META_KEY = "huenit-camera-original-stock-meta";
export const CAMERA_DATED_BACKUP_PREFIX = "huenit-camera-dated-backup-";
export const CAMERA_ORIGINAL_MAIN_NAME = "rd_original_main.py";
export const CAMERA_ORIGINAL_BOOT_NAME = "rd_original_boot.py";
export const CAMERA_ORIGINAL_MARK_NAME = "rd_original.ok";
export const CAMERA_ORIGINAL_JSON_NAME = "rd_original.json";
export const CAMERA_ORIGINAL_EXPORT_NAME = "RobotDriver-camera-original-stock.json";
export const CAMERA_NO_MAIN = "";

export interface CameraBackupFile {
  path: string;
  text: string;
}

export interface OriginalStockBackup {
  root: string;
  savedAt: string;
  hadMain: boolean;
  mainText: string;
  bootText: string;
  files: CameraBackupFile[];
  hash: string;
}

export interface BackupStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const memory = new Map<string, string>();

export const memoryBackupStore: BackupStore = {
  getItem: (key) => memory.get(key) ?? null,
  setItem: (key, value) => {
    memory.set(key, value);
  },
};

function store(): BackupStore {
  try {
    if (typeof localStorage !== "undefined") return localStorage;
  } catch {
    // Node tests and locked-down browsers use the memory store.
  }
  return memoryBackupStore;
}

export function looksLikeBridgeMain(text: string): boolean {
  const body = text || "";
  return /bridge\.py/.test(body) || /RobotDriver camera launcher/.test(body) || /Huenit software launcher/.test(body);
}

export function looksLikeBridgeFile(path: string, text: string): boolean {
  const name = path.split("/").pop() || path;
  if (name === "bridge.py" || name === "menu.py" || name === "rd_find.py" || name === "rd_job.py" || name === "rd_ai.py" || name === "rd_heap.py" || name === "rd_uart.py" || name === "rd_link.py" || name === "rd_file.py" || name === "rd_lcd.py" || name === "safe_main.py") return true;
  if (name === "boot.py" && /RobotDriver camera boot/.test(text)) return true;
  if (name === "_boot_huenitOS.py") return true;
  if (name === "main.py" && looksLikeBridgeMain(text)) return true;
  return /BRIDGE_VERSION\s*=/.test(text) && /CAMREADY/.test(text);
}

export function looksLikeStockBoot(text: string): boolean {
  return !!text.trim() && !looksLikeBridgeFile("/flash/boot.py", text);
}

export function originalBackupHash(backup: Pick<OriginalStockBackup, "root" | "hadMain" | "mainText" | "bootText" | "files">): string {
  const parts = [
    backup.root,
    backup.hadMain ? "main" : "no-main",
    backup.mainText,
    backup.bootText,
    ...backup.files.map((file) => `${file.path}\n${file.text}`),
  ];
  return fnv1a(parts.join("\n--\n"));
}

export function readOriginalStockBackup(target: BackupStore = store()): OriginalStockBackup | null {
  const raw = target.getItem(CAMERA_ORIGINAL_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as OriginalStockBackup;
    if (!parsed || typeof parsed.hash !== "string") return null;
    const hash = originalBackupHash(parsed);
    if (hash !== parsed.hash) return null;
    if (parsed.hadMain && looksLikeBridgeMain(parsed.mainText)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function originalStockBackupReady(target: BackupStore = store()): boolean {
  return !!readOriginalStockBackup(target);
}

/** Fill in boot.py only when the saved original never kept those bytes. A saved boot.py is never replaced. */
export function completeOriginalBootBackup(bootText: string, target: BackupStore = store()): OriginalStockBackup | null {
  const existing = readOriginalStockBackup(target);
  if (!existing) return null;
  if (existing.bootText.trim()) return existing;
  if (!looksLikeStockBoot(bootText)) return existing;
  const backup: OriginalStockBackup = {
    ...existing,
    bootText,
    files: existing.files.some((file) => file.path.endsWith("boot.py"))
      ? existing.files.map((file) => file.path.endsWith("boot.py") ? { ...file, text: bootText } : file)
      : [...existing.files, { path: `${existing.root === "/" ? "" : existing.root}/boot.py`, text: bootText }],
    hash: "",
  };
  backup.hash = originalBackupHash(backup);
  target.setItem(CAMERA_ORIGINAL_KEY, JSON.stringify(backup));
  target.setItem(CAMERA_ORIGINAL_META_KEY, JSON.stringify({ hash: backup.hash, savedAt: backup.savedAt, hadMain: backup.hadMain }));
  return backup;
}

/**
 * Save the untouched stock files once. A later call returns the existing original
 * unchanged, even if the camera now holds bridge files.
 */
export function saveOriginalStockBackup(
  input: {
    root: string;
    files: CameraBackupFile[];
    mainText: string | null;
    bootText: string;
  },
  target: BackupStore = store(),
): { backup: OriginalStockBackup; wrote: boolean; reason: string } {
  const existing = readOriginalStockBackup(target);
  if (existing) {
    return { backup: existing, wrote: false, reason: "Original stock backup already saved. It was left unchanged." };
  }
  const mainText = input.mainText ?? CAMERA_NO_MAIN;
  if (mainText && looksLikeBridgeMain(mainText)) {
    throw new Error("The current main.py is a bridge launcher, so it cannot be saved as the original stock backup.");
  }
  if (mainText && input.files.some((file) => looksLikeBridgeFile(file.path, file.text) && file.path.endsWith("main.py"))) {
    throw new Error("A bridge main.py cannot be saved as the original stock backup.");
  }
  const stockFiles = input.files.filter((file) => !looksLikeBridgeFile(file.path, file.text));
  const backup: OriginalStockBackup = {
    root: input.root,
    savedAt: new Date().toISOString(),
    hadMain: !!mainText.trim(),
    mainText,
    bootText: input.bootText || "",
    files: stockFiles,
    hash: "",
  };
  backup.hash = originalBackupHash(backup);
  target.setItem(CAMERA_ORIGINAL_KEY, JSON.stringify(backup));
  target.setItem(CAMERA_ORIGINAL_META_KEY, JSON.stringify({ hash: backup.hash, savedAt: backup.savedAt, hadMain: backup.hadMain }));
  return { backup, wrote: true, reason: "Original stock backup saved. Later installs will not replace it." };
}

export function saveDatedCameraBackup(
  files: CameraBackupFile[],
  target: BackupStore = store(),
  now = new Date(),
): string {
  const stamp = now.toISOString().replace(/[:.]/g, "-");
  const key = `${CAMERA_DATED_BACKUP_PREFIX}${stamp}`;
  target.setItem(key, JSON.stringify({ savedAt: now.toISOString(), files }));
  return key;
}

export function importOriginalStockBackup(raw: string, target: BackupStore = store()): OriginalStockBackup | null {
  try {
    const parsed = JSON.parse(raw) as OriginalStockBackup;
    if (!parsed || typeof parsed.hash !== "string") return null;
    if (originalBackupHash(parsed) !== parsed.hash) return null;
    if (parsed.hadMain && looksLikeBridgeMain(parsed.mainText)) return null;
    const existing = readOriginalStockBackup(target);
    if (existing) return existing;
    target.setItem(CAMERA_ORIGINAL_KEY, JSON.stringify(parsed));
    target.setItem(CAMERA_ORIGINAL_META_KEY, JSON.stringify({ hash: parsed.hash, savedAt: parsed.savedAt, hadMain: parsed.hadMain }));
    return parsed;
  } catch {
    return null;
  }
}

/** Known stock HUENIT /flash: boot.py present, and no stock main.py. Bridge files are excluded. */
export function knownStockBackupInput(input: {
  root: string;
  bootText: string;
  mainText: string;
  files: CameraBackupFile[];
}): { root: string; files: CameraBackupFile[]; mainText: null; bootText: string } | null {
  if (!looksLikeStockBoot(input.bootText)) return null;
  if (input.mainText.trim() && !looksLikeBridgeMain(input.mainText)) return null;
  return {
    root: input.root,
    files: input.files.filter((file) => !looksLikeBridgeFile(file.path, file.text)),
    mainText: null,
    bootText: input.bootText,
  };
}

export function originalFromCameraCopies(input: {
  root: string;
  mark: string;
  bootText: string;
  mainText: string;
}): OriginalStockBackup | null {
  if (!input.mark.trim() || !looksLikeStockBoot(input.bootText)) return null;
  if (input.mainText.trim() && looksLikeBridgeMain(input.mainText)) return null;
  const backup: OriginalStockBackup = {
    root: input.root,
    savedAt: new Date().toISOString(),
    hadMain: !!input.mainText.trim(),
    mainText: input.mainText.trim() ? input.mainText : CAMERA_NO_MAIN,
    bootText: input.bootText,
    files: [
      { path: `${input.root === "/" ? "" : input.root}/boot.py`, text: input.bootText },
      ...(input.mainText.trim() ? [{ path: `${input.root === "/" ? "" : input.root}/main.py`, text: input.mainText }] : []),
    ],
    hash: "",
  };
  backup.hash = originalBackupHash(backup);
  if (input.mark.trim() !== backup.hash && input.mark.trim().length < 4) return null;
  return backup;
}

export function restorePlan(backup: OriginalStockBackup): {
  writeMain: string | null;
  writeBoot: string | null;
  removeMain: boolean;
  removeBridgeFiles: string[];
} {
  return {
    writeMain: backup.hadMain ? backup.mainText : null,
    writeBoot: backup.bootText.trim() ? backup.bootText : null,
    removeMain: !backup.hadMain,
    removeBridgeFiles: ["bridge.py", "menu.py", "rd_heap.py", "rd_uart.py", "rd_link.py", "rd_file.py", "rd_find.py", "rd_job.py", "rd_ai.py", "rd_lcd.py", "safe_main.py", "_boot_huenitOS.py", "rd_safe", "main.py.bak", "rd_boot.log"],
  };
}

export function cameraOriginalPaths(root: string): { main: string; boot: string; mark: string; json: string } {
  const prefix = root === "/" ? "" : root;
  return {
    main: `${prefix}/${CAMERA_ORIGINAL_MAIN_NAME}`,
    boot: `${prefix}/${CAMERA_ORIGINAL_BOOT_NAME}`,
    mark: `${prefix}/${CAMERA_ORIGINAL_MARK_NAME}`,
    json: `${prefix}/${CAMERA_ORIGINAL_JSON_NAME}`,
  };
}
