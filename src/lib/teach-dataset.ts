import { zipStore } from "./zip-store";

export const TEACH_CLASSES = ["workpiece", "mat corner", "burned mark", "custom"] as const;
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
  source: "huenit-usb" | "bridge" | "mock";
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

export async function deleteTeachSample(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(SAMPLES, "readwrite");
  tx.objectStore(SAMPLES).delete(id);
  await txDone(tx);
}

export async function saveTeachModelRecord(record: { id: string; classes: string[]; weights: ArrayBuffer; accuracy: number; trainedAt: number }): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(MODELS, "readwrite");
  tx.objectStore(MODELS).put(record);
  await txDone(tx);
}

export async function loadTeachModelRecord(): Promise<{ id: string; classes: string[]; weights: ArrayBuffer; accuracy: number; trainedAt: number } | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const request = db.transaction(MODELS, "readonly").objectStore(MODELS).get("latest");
    request.onsuccess = () => resolve((request.result as { id: string; classes: string[]; weights: ArrayBuffer; accuracy: number; trainedAt: number } | undefined) ?? null);
    request.onerror = () => reject(request.error ?? new Error("Could not read the trained model."));
  });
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
  for (const sample of samples) for (const box of sample.boxes) names.add(box.className);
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
    if (format === "yolo" || format === "both") {
      files.push({ name: `yolo/images/${stem}.jpg`, bytes: jpeg });
      files.push({ name: `yolo/labels/${stem}.txt`, text: `${sample.boxes.map((box) => yoloLine(box, sample.width, sample.height, classes)).join("\n")}\n` });
    }
    if (format === "voc" || format === "both") {
      files.push({ name: `voc/JPEGImages/${stem}.jpg`, bytes: jpeg });
      files.push({ name: `voc/Annotations/${stem}.xml`, text: vocXml(sample, `${stem}.jpg`) });
    }
  });
  return zipStore(files);
}

export function contributionZip(samples: readonly TeachSample[]): Blob {
  const labeled = samples.filter((sample) => sample.boxes.length);
  const classes = teachClasses(labeled);
  const files: Array<{ name: string; text?: string; bytes?: Uint8Array }> = [
    { name: "PRIVACY.txt", text: contributionNote() },
    { name: "manifest.json", text: teachManifest(labeled) },
    { name: "classes.txt", text: `${classes.join("\n")}\n` },
  ];
  labeled.forEach((sample, index) => {
    const stem = String(index + 1).padStart(4, "0");
    files.push({ name: `images/${stem}.jpg`, bytes: new Uint8Array(sample.jpeg) });
    files.push({ name: `labels/${stem}.txt`, text: `${sample.boxes.map((box) => yoloLine(box, sample.width, sample.height, classes)).join("\n")}\n` });
  });
  return zipStore(files);
}

export function contributionNote(): string {
  return [
    "RobotDriver community contribution",
    "This zip contains labeled HUENIT camera frames you chose to share.",
    "Nothing is uploaded automatically. Sharing uses the phone share sheet.",
    "Leave out frames that show people, addresses, or anything you do not want to share.",
  ].join("\n");
}
