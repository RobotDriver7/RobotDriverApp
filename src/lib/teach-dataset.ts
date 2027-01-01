import { zipRead, zipStore } from "./zip-store";

export const TEACH_CLASSES = ["workpiece", "mat corner", "burned mark", "coin", "custom"] as const;
export type TeachClass = (typeof TEACH_CLASSES)[number] | string;

export interface TeachBox {
  className: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface TeachSample {
  id: string;
  createdAt: number;
  width: number;
  height: number;
  jpeg: ArrayBuffer;
  boxes: TeachBox[];
  pose: { x: number; y: number; z: number };
  wristDeg: number;
  lighting: string;
  source: "huenit-usb" | "bridge" | "mock" | "phone";
}

export interface TeachManifestSample {
  id: string;
  file: string;
  width: number;
  height: number;
  pose: TeachSample["pose"];
  wristDeg: number;
  lighting: string;
  source: TeachSample["source"];
  boxes: TeachBox[];
}

const DB_NAME = "robotdriver-teach";
const SAMPLES = "samples";
const MODELS = "models";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(SAMPLES)) db.createObjectStore(SAMPLES, { keyPath: "id" });
      if (!db.objectStoreNames.contains(MODELS)) db.createObjectStore(MODELS, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Teach database could not open."));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Teach database write failed."));
  });
}

export async function saveTeachSample(sample: TeachSample): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(SAMPLES, "readwrite");
  tx.objectStore(SAMPLES).put(sample);
  await txDone(tx);
}

export async function listTeachSamples(): Promise<TeachSample[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const request = db.transaction(SAMPLES, "readonly").objectStore(SAMPLES).getAll();
    request.onsuccess = () => {
      const rows = (request.result as TeachSample[]).sort((a, b) => b.createdAt - a.createdAt);
      resolve(rows);
    };
    request.onerror = () => reject(request.error ?? new Error("Could not read the Teach dataset."));
  });
}

export function sampleLabel(sample: TeachSample): string {
  return sample.boxes.map((box) => box.className.trim()).find(Boolean) || "";
}

export async function labelTeachSamples(ids: readonly string[], label: string): Promise<number> {
  const name = label.trim();
  if (!name) throw new Error("Type a label first.");
  const samples = await listTeachSamples();
  let changed = 0;
  for (const sample of samples) {
    if (!ids.includes(sample.id)) continue;
    const box = sample.boxes[0] ?? { className: name, x: 0, y: 0, w: sample.width, h: sample.height };
    await saveTeachSample({
      ...sample,
      boxes: [{ ...box, className: name, w: box.w || sample.width, h: box.h || sample.height }],
    });
    changed += 1;
  }
  return changed;
}

export async function deleteTeachSample(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(SAMPLES, "readwrite");
  tx.objectStore(SAMPLES).delete(id);
  await txDone(tx);
}

export interface TeachModelRecord {
  id: string;
  name?: string;
  classes: string[];
  weights: ArrayBuffer;
  accuracy: number;
  trainedAt: number;
}

export async function saveTeachModelRecord(record: TeachModelRecord): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(MODELS, "readwrite");
  tx.objectStore(MODELS).put(record);
  await txDone(tx);
}

export async function loadTeachModelRecord(): Promise<TeachModelRecord | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const request = db.transaction(MODELS, "readonly").objectStore(MODELS).get("latest");
    request.onsuccess = () => resolve((request.result as TeachModelRecord | undefined) ?? null);
    request.onerror = () => reject(request.error ?? new Error("Could not read the trained model."));
  });
}

export async function listTeachModels(): Promise<TeachModelRecord[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const request = db.transaction(MODELS, "readonly").objectStore(MODELS).getAll();
    request.onsuccess = () => {
      const rows = (request.result as TeachModelRecord[]).filter((row) => row.id !== "latest");
      rows.sort((a, b) => b.trainedAt - a.trainedAt);
      resolve(rows);
    };
    request.onerror = () => reject(request.error ?? new Error("Could not list trained models."));
  });
}

export async function loadTeachModelById(id: string): Promise<TeachModelRecord | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const request = db.transaction(MODELS, "readonly").objectStore(MODELS).get(id);
    request.onsuccess = () => resolve((request.result as TeachModelRecord | undefined) ?? null);
    request.onerror = () => reject(request.error ?? new Error("Could not read the trained model."));
  });
}

export async function renameTeachModel(id: string, name: string): Promise<void> {
  const record = await loadTeachModelById(id);
  if (!record) throw new Error("That model is not saved on this phone.");
  await saveTeachModelRecord({ ...record, name: name.trim() || record.name || "Model" });
  const latest = await loadTeachModelRecord();
  if (latest && latest.trainedAt === record.trainedAt) await saveTeachModelRecord({ ...latest, name: name.trim() || latest.name });
}

export async function deleteTeachModel(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(MODELS, "readwrite");
  tx.objectStore(MODELS).delete(id);
  await txDone(tx);
}

export function classIndex(classes: readonly string[], name: string): number {
  const index = classes.indexOf(name);
  return index >= 0 ? index : classes.length;
}

export function yoloLine(box: TeachBox, width: number, height: number, classes: readonly string[]): string {
  const cx = (box.x + box.w / 2) / width;
  const cy = (box.y + box.h / 2) / height;
  const nw = box.w / width;
  const nh = box.h / height;
  return `${classIndex(classes, box.className)} ${cx.toFixed(6)} ${cy.toFixed(6)} ${nw.toFixed(6)} ${nh.toFixed(6)}`;
}

function xmlEscape(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function vocXml(sample: Pick<TeachSample, "id" | "width" | "height" | "boxes">, fileName: string): string {
  const objects = sample.boxes.map((box) => [
    "  <object>",
    `    <name>${xmlEscape(box.className)}</name>`,
    "    <bndbox>",
    `      <xmin>${Math.round(box.x)}</xmin>`,
    `      <ymin>${Math.round(box.y)}</ymin>`,
    `      <xmax>${Math.round(box.x + box.w)}</xmax>`,
    `      <ymax>${Math.round(box.y + box.h)}</ymax>`,
    "    </bndbox>",
    "  </object>",
  ].join("\n")).join("\n");
  return [
    "<annotation>",
    `  <filename>${xmlEscape(fileName)}</filename>`,
    "  <size>",
    `    <width>${sample.width}</width>`,
    `    <height>${sample.height}</height>`,
    "    <depth>3</depth>",
    "  </size>",
    objects,
    "</annotation>",
    "",
  ].join("\n");
}

export function teachClasses(samples: readonly TeachSample[]): string[] {
  const names = new Set<string>(TEACH_CLASSES);
  for (const sample of samples) for (const box of sample.boxes) if (box.className.trim()) names.add(box.className.trim());
  return [...names];
}

export function teachManifest(samples: readonly TeachSample[]): string {
  const classes = teachClasses(samples);
  const rows: TeachManifestSample[] = samples.map((sample, index) => ({
    id: sample.id,
    file: `images/${String(index + 1).padStart(4, "0")}.jpg`,
    width: sample.width,
    height: sample.height,
    pose: sample.pose,
    wristDeg: sample.wristDeg,
    lighting: sample.lighting,
    source: sample.source,
    boxes: sample.boxes,
  }));
  return JSON.stringify({
    version: 1,
    camera: "HUENIT K210",
    note: "Frames come from the HUENIT camera on USB, not the phone camera.",
    classes,
    samples: rows,
  }, null, 2);
}

export function teachExportZip(samples: readonly TeachSample[], format: "yolo" | "voc" | "both" = "both"): Blob {
  const classes = teachClasses(samples);
  const files: Array<{ name: string; text?: string; bytes?: Uint8Array }> = [
    { name: "manifest.json", text: teachManifest(samples) },
    { name: "classes.txt", text: `${classes.join("\n")}\n` },
  ];
  samples.forEach((sample, index) => {
    const stem = String(index + 1).padStart(4, "0");
    const jpeg = new Uint8Array(sample.jpeg);
    files.push({ name: `robotdriver/images/${stem}.jpg`, bytes: jpeg });
    if (format === "yolo" || format === "both") {
      files.push({ name: `yolo/images/${stem}.jpg`, bytes: jpeg });
      files.push({ name: `yolo/labels/${stem}.txt`, text: `${sample.boxes.map((box) => yoloLine(box, sample.width, sample.height, classes)).join("\n")}\n` });
    }
    if (format === "voc" || format === "both") {
      files.push({ name: `voc/JPEGImages/${stem}.jpg`, bytes: jpeg });
      files.push({ name: `voc/Annotations/${stem}.xml`, text: vocXml(sample, `${stem}.jpg`) });
    }
  });
  files.push({ name: "robotdriver/manifest.json", text: teachManifest(samples) });
  return zipStore(files);
}

function jpegBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

/** Restore labeled HUENIT frames from a RobotDriver dataset zip. */
export async function teachImportZip(buffer: ArrayBuffer): Promise<TeachSample[]> {
  const entries = await zipRead(buffer);
  const byName = new Map(entries.map((entry) => [entry.name, entry.bytes]));
  const manifestBytes = byName.get("robotdriver/manifest.json") ?? byName.get("manifest.json");
  if (!manifestBytes) throw new Error("That zip has no Teach manifest.");
  const manifest = JSON.parse(new TextDecoder().decode(manifestBytes)) as {
    samples?: Array<TeachManifestSample & { id?: string }>;
  };
  if (!Array.isArray(manifest.samples)) throw new Error("That Teach manifest could not be read.");
  const samples: TeachSample[] = [];
  for (const [index, row] of manifest.samples.entries()) {
    const stem = String(index + 1).padStart(4, "0");
    const jpeg = byName.get(`robotdriver/images/${stem}.jpg`)
      ?? byName.get(`yolo/images/${stem}.jpg`)
      ?? byName.get(`voc/JPEGImages/${stem}.jpg`)
      ?? byName.get(`images/${stem}.jpg`);
    if (!jpeg) continue;
    samples.push({
      id: typeof row.id === "string" ? row.id : `import-${stem}-${Date.now()}`,
      createdAt: Date.now() - index,
      width: row.width || 320,
      height: row.height || 240,
      jpeg: jpegBuffer(jpeg),
      boxes: Array.isArray(row.boxes) ? row.boxes : [],
      pose: row.pose ?? { x: 0, y: 180, z: 60 },
      wristDeg: row.wristDeg ?? 0,
      lighting: row.lighting || "room",
      source: row.source === "huenit-usb" || row.source === "bridge" || row.source === "phone" ? row.source : "mock",
    });
  }
  if (!samples.length) throw new Error("That dataset zip has no camera frames.");
  return samples;
}
