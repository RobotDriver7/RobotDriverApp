import { clampPreset, type MaterialPreset } from "./materials";
import type { LibraryProject } from "./project-library";
import { parseProjectFile, projectFile } from "./project-library";

export interface FocusResult {
  id: string;
  savedAt: number;
  presetId: string;
  presetName: string;
  square?: number;
  label?: string;
  variable?: string;
  focusZ: number;
  powerPercent: number;
  speedMmMin: number;
}

export interface TeachModelFile {
  format: "robotdriver-teach-model";
  version: 1;
  classes: string[];
  accuracy: number;
  trainedAt: number;
  weights: string;
}

const FOCUS_KEY = "robotdriver-focus-results";

function bytesToBase64(bytes: ArrayBuffer): string {
  const view = new Uint8Array(bytes);
  let binary = "";
  for (const value of view) binary += String.fromCharCode(value);
  return btoa(binary);
}

function base64ToBytes(text: string): ArrayBuffer {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

export function projectDownloadName(name: string): string {
  const stem = (name || "robotdriver-project").replace(/[^\w.-]+/g, "-").replace(/^-|-$/g, "") || "robotdriver-project";
  return `${stem}.robotdriver`;
}

export function presetsFile(presets: readonly MaterialPreset[]): string {
  return JSON.stringify({
    format: "robotdriver-presets",
    version: 1,
    presets: presets.filter((preset) => !preset.builtin).map((preset) => clampPreset({ ...preset, builtin: false })),
  }, null, 2);
}

export function parsePresetsFile(text: string): MaterialPreset[] | null {
  try {
    const parsed = JSON.parse(text) as { format?: string; presets?: MaterialPreset[] };
    if (parsed?.format !== "robotdriver-presets" || !Array.isArray(parsed.presets)) return null;
    return parsed.presets
      .filter((preset) => preset && typeof preset.name === "string")
      .map((preset) => clampPreset({ ...preset, builtin: false, id: preset.id || `import-${Date.now()}` }));
  } catch {
    return null;
  }
}

export function focusResultsFile(results: readonly FocusResult[]): string {
  return JSON.stringify({ format: "robotdriver-focus", version: 1, results }, null, 2);
}

export function parseFocusResultsFile(text: string): FocusResult[] | null {
  try {
    const parsed = JSON.parse(text) as { format?: string; results?: FocusResult[] };
    if (parsed?.format !== "robotdriver-focus" || !Array.isArray(parsed.results)) return null;
    return parsed.results.filter((row) => row && typeof row.presetName === "string" && Number.isFinite(row.focusZ));
  } catch {
    return null;
  }
}

export function readFocusResults(storage: Pick<Storage, "getItem"> = localStorage): FocusResult[] {
  try {
    const parsed = JSON.parse(storage.getItem(FOCUS_KEY) || "[]") as FocusResult[];
    return Array.isArray(parsed) ? parsed.filter((row) => row && typeof row.id === "string") : [];
  } catch {
    return [];
  }
}

export function saveFocusResult(result: FocusResult, storage: Pick<Storage, "getItem" | "setItem"> = localStorage): FocusResult[] {
  const next = [result, ...readFocusResults(storage).filter((row) => row.id !== result.id)].slice(0, 40);
  storage.setItem(FOCUS_KEY, JSON.stringify(next));
  return next;
}

export function replaceFocusResults(results: readonly FocusResult[], storage: Pick<Storage, "setItem"> = localStorage): void {
  storage.setItem(FOCUS_KEY, JSON.stringify(results.slice(0, 40)));
}

export function teachModelFile(record: { classes: string[]; weights: ArrayBuffer; accuracy: number; trainedAt: number }): string {
  const file: TeachModelFile = {
    format: "robotdriver-teach-model",
    version: 1,
    classes: record.classes,
    accuracy: record.accuracy,
    trainedAt: record.trainedAt,
    weights: bytesToBase64(record.weights),
  };
  return JSON.stringify(file);
}

export function parseTeachModelFile(text: string): { classes: string[]; weights: ArrayBuffer; accuracy: number; trainedAt: number } | null {
  try {
    const parsed = JSON.parse(text) as TeachModelFile;
    if (parsed?.format !== "robotdriver-teach-model" || !Array.isArray(parsed.classes) || typeof parsed.weights !== "string") return null;
    return {
      classes: parsed.classes.filter((name) => typeof name === "string"),
      weights: base64ToBytes(parsed.weights),
      accuracy: Number(parsed.accuracy) || 0,
      trainedAt: Number(parsed.trainedAt) || Date.now(),
    };
  } catch {
    return null;
  }
}

export function savedWorkKind(text: string): "project" | "presets" | "focus" | "model" | null {
  try {
    const parsed = JSON.parse(text) as { format?: string };
    if (parsed?.format === "robotdriver-project") return "project";
    if (parsed?.format === "robotdriver-presets") return "presets";
    if (parsed?.format === "robotdriver-focus") return "focus";
    if (parsed?.format === "robotdriver-teach-model") return "model";
    if (parseProjectFile(text)) return "project";
    return null;
  } catch {
    return null;
  }
}

export function projectBlob(project: LibraryProject): Blob {
  return new Blob([projectFile(project)], { type: "application/json" });
}
