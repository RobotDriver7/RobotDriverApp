import { fnv1a } from "./camera-repl";

/** Write-once original stock backup. Later installs must never replace this. */
export const CAMERA_ORIGINAL_KEY = "huenit-camera-original-stock";
export const CAMERA_ORIGINAL_META_KEY = "huenit-camera-original-stock-meta";
export const CAMERA_DATED_BACKUP_PREFIX = "huenit-camera-dated-backup-";
export const CAMERA_ORIGINAL_MAIN_NAME = "rd_original_main.py";
export const CAMERA_ORIGINAL_BOOT_NAME = "rd_original_boot.py";
export const CAMERA_ORIGINAL_MARK_NAME = "rd_original.ok";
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
  if (name === "bridge.py" || name === "menu.py") return true;
  if (name === "main.py" && looksLikeBridgeMain(text)) return true;
  return /BRIDGE_VERSION\s*=/.test(text) && /CAMREADY/.test(text);
}

export function looksLikeStockBoot(text: string): boolean {
  return !!text.trim() && !looksLikeBridgeFile("boot.py", text);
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
  if (input.files.some((file) => looksLikeBridgeFile(file.path, file.text) && file.path.endsWith("main.py"))) {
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

export function restorePlan(backup: OriginalStockBackup): {
  writeMain: string | null;
  removeMain: boolean;
  removeBridgeFiles: string[];
} {
  return {
    writeMain: backup.hadMain ? backup.mainText : null,
    removeMain: !backup.hadMain,
    removeBridgeFiles: ["bridge.py", "menu.py", "main.py.bak"],
  };
}

export function cameraOriginalPaths(root: string): { main: string; boot: string; mark: string } {
  const prefix = root === "/" ? "" : root;
  return {
    main: `${prefix}/${CAMERA_ORIGINAL_MAIN_NAME}`,
    boot: `${prefix}/${CAMERA_ORIGINAL_BOOT_NAME}`,
    mark: `${prefix}/${CAMERA_ORIGINAL_MARK_NAME}`,
  };
}
