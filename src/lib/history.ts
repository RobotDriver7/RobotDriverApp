import type { MaterialPreset } from "./materials";
import type { JobPlacement } from "./placement";
import type { PowerScale } from "./laser";

export interface JobRecord {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  thumbnail: string;
  sourceKind: "gcode" | "image" | "svg";
  sourceName: string;
  sourceText: string;
  finalGcode: string;
  placement: JobPlacement | null;
  laserPower: number;
  laserScale: PowerScale;
  feed: number;
  passes: number;
  lineIntervalMm: number;
  materialPresetId: string | null;
}

const DB_NAME = "huenit-jobs";
const JOBS = "jobs";
const PRESETS = "presets";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 2);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(JOBS)) db.createObjectStore(JOBS, { keyPath: "id" });
      if (!db.objectStoreNames.contains(PRESETS)) db.createObjectStore(PRESETS, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB open failed"));
  });
}

export async function listJobs(): Promise<JobRecord[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(JOBS, "readonly");
    const request = tx.objectStore(JOBS).getAll();
    request.onsuccess = () => {
      const rows = (request.result as JobRecord[]).sort((a, b) => b.updatedAt - a.updatedAt);
      resolve(rows);
    };
    request.onerror = () => reject(request.error ?? new Error("Could not read jobs"));
  });
}

export async function saveJob(job: JobRecord): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(JOBS, "readwrite");
    tx.objectStore(JOBS).put(job);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Could not save job"));
  });
}

export async function deleteJob(id: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(JOBS, "readwrite");
    tx.objectStore(JOBS).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Could not delete job"));
  });
}

export function newJobId(): string {
  return `job-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export async function listCustomPresets(): Promise<MaterialPreset[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(PRESETS, "readonly");
    const request = tx.objectStore(PRESETS).getAll();
    request.onsuccess = () => {
      const rows = (request.result as MaterialPreset[]).sort((a, b) => a.name.localeCompare(b.name));
      resolve(rows);
    };
    request.onerror = () => reject(request.error ?? new Error("Could not read material presets"));
  });
}

export async function saveCustomPreset(preset: MaterialPreset): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(PRESETS, "readwrite");
    tx.objectStore(PRESETS).put({ ...preset, builtin: false });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Could not save material preset"));
  });
}

export async function deleteCustomPreset(id: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(PRESETS, "readwrite");
    tx.objectStore(PRESETS).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Could not delete material preset"));
  });
}
