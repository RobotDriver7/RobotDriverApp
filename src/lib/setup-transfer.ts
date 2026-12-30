import { clampPreset, type MaterialPreset } from "./materials";
import type { JobRecord } from "./history";
import type { MatFit } from "./mat-pose";
import {
  CALIBRATION_FIELDS,
  calibrationKey,
  readCalibrationRaw,
  writeCalibrationRaw,
  type CalibrationField,
  type KeyValueStore,
  type SetupScope,
} from "./setup-store";

export const SETUP_KIND = "robotdriver-setup";
export const SETUP_VERSION = 1;
export const SETUP_FILE_NAME = "robotdriver-setup.json";
/** One calibration code should stay a single scan. Longer job exports split. */
export const QR_CHUNK_CHARS = 900;
export const QR_SINGLE_URL_CHARS = 1400;
const MAX_TEXT_CHARS = 12_000_000;

export interface SetupCalibration {
  matFit?: unknown;
  reference?: unknown;
  skew?: unknown;
  heightCal?: unknown;
  bareDotPixel?: unknown;
  pointerS?: number;
  pointerThreshold?: number;
  surfaceZ?: number;
}

export interface SetupPayload {
  kind: typeof SETUP_KIND;
  v: typeof SETUP_VERSION;
  scope: SetupScope;
  savedAt: number;
  calibration: SetupCalibration;
  presets?: MaterialPreset[];
  jobs?: JobRecord[];
  checksum: string;
}

export interface SetupExportOptions {
  scope: SetupScope;
  includePresets?: boolean;
  includeJobs?: boolean;
  presets?: MaterialPreset[];
  jobs?: JobRecord[];
  now?: number;
}

export type SetupParseResult =
  | { ok: true; payload: SetupPayload }
  | { ok: false; error: string };

const FIELD_TO_CAL: Record<CalibrationField, keyof SetupCalibration | null> = {
  "mat-fit": "matFit",
  reference: "reference",
  skew: "skew",
  "dot-cal": "heightCal",
  "dot-bare": "bareDotPixel",
  "pointer-s": "pointerS",
  "pointer-threshold": "pointerThreshold",
  "surface-z": "surfaceZ",
};

export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortValue(value));
}

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortValue);
  if (value && typeof value === "object") {
    const input = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(input).sort()) out[key] = sortValue(input[key]);
    return out;
  }
  return value;
}

export async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function bodyForChecksum(payload: Omit<SetupPayload, "checksum">): string {
  return canonicalJson(payload);
}

export async function sealPayload(body: Omit<SetupPayload, "checksum">): Promise<SetupPayload> {
  const checksum = await sha256Hex(bodyForChecksum(body));
  return { ...body, checksum };
}

function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function point(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const item = value as { x?: unknown; y?: unknown };
  return finite(item.x) && finite(item.y);
}

function validMatFit(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const fit = value as {
    pose?: { origin?: unknown; angleDeg?: unknown; scale?: unknown; points?: unknown };
    rmsMm?: unknown;
    scale?: unknown;
    widthMm?: unknown;
    heightMm?: unknown;
    ok?: unknown;
    message?: unknown;
    residuals?: unknown;
  };
  if (!fit.pose || !point(fit.pose.origin) || !finite(fit.pose.angleDeg) || !finite(fit.pose.scale)) return false;
  if (!Array.isArray(fit.pose.points) || fit.pose.points.length < 1 || fit.pose.points.length > 8) return false;
  for (const raw of fit.pose.points) {
    if (!raw || typeof raw !== "object") return false;
    const item = raw as { inchX?: unknown; inchY?: unknown; arm?: unknown; z?: unknown };
    if (!finite(item.inchX) || !finite(item.inchY) || !point(item.arm)) return false;
    if (item.z !== undefined && !finite(item.z)) return false;
  }
  if (!finite(fit.rmsMm) || !finite(fit.scale) || !finite(fit.widthMm) || !finite(fit.heightMm)) return false;
  if (typeof fit.ok !== "boolean" || typeof fit.message !== "string") return false;
  if (fit.residuals !== undefined && !Array.isArray(fit.residuals)) return false;
  return fit.widthMm > 20 && fit.widthMm < 400 && fit.heightMm > 20 && fit.heightMm < 400;
}

function validReference(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const item = value as { x?: unknown; y?: unknown; z?: unknown };
  return finite(item.x) && finite(item.y) && finite(item.z);
}

function validSkew(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const item = value as { measured?: unknown; expected?: unknown; measuredB?: unknown; expectedB?: unknown };
  if (!point(item.measured) || !point(item.expected)) return false;
  if (item.measuredB !== undefined && !point(item.measuredB)) return false;
  if (item.expectedB !== undefined && !point(item.expectedB)) return false;
  return true;
}

function validHeight(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const item = value as { z1?: unknown; z2?: unknown; pixel1?: unknown; pixel2?: unknown; capture?: { x?: unknown; y?: unknown; z?: unknown } };
  return finite(item.z1) && finite(item.z2) && point(item.pixel1) && point(item.pixel2) && !!item.capture && finite(item.capture.x) && finite(item.capture.y) && finite(item.capture.z);
}

function validPreset(value: unknown): value is MaterialPreset {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<MaterialPreset>;
  return typeof item.id === "string" && item.id.length > 0 && item.id.length < 80
    && typeof item.name === "string" && item.name.length < 80
    && finite(item.powerPercent) && finite(item.speedMmMin) && finite(item.passes) && finite(item.lineIntervalMm)
    && typeof item.notes === "string";
}

function validJob(value: unknown): value is JobRecord {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<JobRecord>;
  return typeof item.id === "string" && item.id.length > 0 && item.id.length < 120
    && typeof item.name === "string"
    && typeof item.sourceText === "string"
    && typeof item.finalGcode === "string"
    && finite(item.createdAt) && finite(item.updatedAt)
    && finite(item.laserPower) && finite(item.feed) && finite(item.passes) && finite(item.lineIntervalMm);
}

export function validateCalibration(calibration: SetupCalibration): string | null {
  if (calibration.matFit !== undefined && !validMatFit(calibration.matFit)) return "The mat registration in this setup is not valid.";
  if (calibration.reference !== undefined && !validReference(calibration.reference)) return "The saved reference in this setup is not valid.";
  if (calibration.skew !== undefined && !validSkew(calibration.skew)) return "The skew correction in this setup is not valid.";
  if (calibration.heightCal !== undefined && !validHeight(calibration.heightCal)) return "The height calibration in this setup is not valid.";
  if (calibration.bareDotPixel !== undefined && !point(calibration.bareDotPixel)) return "The pointer dot sample in this setup is not valid.";
  if (calibration.pointerS !== undefined && (!finite(calibration.pointerS) || calibration.pointerS < 1 || calibration.pointerS > 5)) {
    return "The pointer level in this setup is not valid.";
  }
  if (calibration.pointerThreshold !== undefined && (!finite(calibration.pointerThreshold) || calibration.pointerThreshold < 1 || calibration.pointerThreshold > 40)) {
    return "The pointer threshold in this setup is not valid.";
  }
  if (calibration.surfaceZ !== undefined && !finite(calibration.surfaceZ)) return "The surface height in this setup is not valid.";
  return null;
}

function parseJsonObject(text: string): Record<string, unknown> | null {
  try {
    const value = JSON.parse(text) as unknown;
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

export async function parseSetupPayload(text: string): Promise<SetupParseResult> {
  if (text.length > MAX_TEXT_CHARS) return { ok: false, error: "That setup file is too large." };
  const raw = parseJsonObject(text);
  if (!raw) return { ok: false, error: "That setup could not be read." };
  if (raw.kind !== SETUP_KIND) return { ok: false, error: "That file is not a robotdriver setup." };
  if (raw.v !== SETUP_VERSION) return { ok: false, error: "That setup was made by a different app version." };
  if (raw.scope !== "real" && raw.scope !== "mock") return { ok: false, error: "That setup does not say whether it is for the real arm or the mock arm." };
  if (typeof raw.checksum !== "string" || !/^[0-9a-f]{64}$/.test(raw.checksum)) return { ok: false, error: "That setup is missing its checksum." };
  if (!raw.calibration || typeof raw.calibration !== "object") return { ok: false, error: "That setup has no calibration." };
  const calibration = raw.calibration as SetupCalibration;
  const calError = validateCalibration(calibration);
  if (calError) return { ok: false, error: calError };
  if (raw.presets !== undefined) {
    if (!Array.isArray(raw.presets) || raw.presets.some((item) => !validPreset(item))) return { ok: false, error: "A saved preset in this setup is not valid." };
  }
  if (raw.jobs !== undefined) {
    if (!Array.isArray(raw.jobs) || raw.jobs.some((item) => !validJob(item))) return { ok: false, error: "A saved job in this setup is not valid." };
  }
  const body: Omit<SetupPayload, "checksum"> = {
    kind: SETUP_KIND,
    v: SETUP_VERSION,
    scope: raw.scope,
    savedAt: finite(raw.savedAt) ? raw.savedAt : 0,
    calibration,
  };
  if (Array.isArray(raw.presets)) body.presets = raw.presets as MaterialPreset[];
  if (Array.isArray(raw.jobs)) body.jobs = raw.jobs as JobRecord[];
  const checksum = await sha256Hex(bodyForChecksum(body));
  if (checksum !== raw.checksum) return { ok: false, error: "That setup failed its checksum. Saved settings were left unchanged." };
  return { ok: true, payload: { ...body, checksum } };
}

function readNumber(store: KeyValueStore, scope: SetupScope, field: CalibrationField): number | undefined {
  const raw = store.getItem(calibrationKey(scope, field));
  if (raw == null || raw === "") return undefined;
  const value = Number(raw);
  return Number.isFinite(value) ? value : undefined;
}

function readJson(store: KeyValueStore, scope: SetupScope, field: CalibrationField): unknown {
  const raw = store.getItem(calibrationKey(scope, field));
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return undefined;
  }
}

export function calibrationFromStore(store: KeyValueStore, scope: SetupScope): SetupCalibration {
  const calibration: SetupCalibration = {};
  const matFit = readJson(store, scope, "mat-fit");
  const reference = readJson(store, scope, "reference");
  const skew = readJson(store, scope, "skew");
  const heightCal = readJson(store, scope, "dot-cal");
  const bareDotPixel = readJson(store, scope, "dot-bare");
  if (matFit !== undefined) calibration.matFit = matFit;
  if (reference !== undefined) calibration.reference = reference;
  if (skew !== undefined) calibration.skew = skew;
  if (heightCal !== undefined) calibration.heightCal = heightCal;
  if (bareDotPixel !== undefined) calibration.bareDotPixel = bareDotPixel;
  const pointerS = readNumber(store, scope, "pointer-s");
  const pointerThreshold = readNumber(store, scope, "pointer-threshold");
  const surfaceZ = readNumber(store, scope, "surface-z");
  if (pointerS !== undefined) calibration.pointerS = pointerS;
  if (pointerThreshold !== undefined) calibration.pointerThreshold = pointerThreshold;
  if (surfaceZ !== undefined) calibration.surfaceZ = surfaceZ;
  return calibration;
}

export async function buildSetupPayload(store: KeyValueStore, options: SetupExportOptions): Promise<SetupPayload> {
  const body: Omit<SetupPayload, "checksum"> = {
    kind: SETUP_KIND,
    v: SETUP_VERSION,
    scope: options.scope,
    savedAt: options.now ?? Date.now(),
    calibration: calibrationFromStore(store, options.scope),
  };
  if (body.calibration.matFit && typeof body.calibration.matFit === "object") {
    const fit = body.calibration.matFit as MatFit;
    body.calibration.matFit = { ...fit, residuals: [], message: "Imported mat registration." };
  }
  if (options.includePresets) body.presets = (options.presets ?? []).filter((preset) => !preset.builtin).map((preset) => clampPreset({ ...preset, builtin: false }));
  if (options.includeJobs) body.jobs = options.jobs ?? [];
  return sealPayload(body);
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(text: string): Uint8Array | null {
  try {
    const padded = text.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((text.length + 3) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

async function pipeBytes(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const compressed = new Blob([copy.buffer]).stream().pipeThrough(stream);
  const buffer = await new Response(compressed).arrayBuffer();
  return new Uint8Array(buffer);
}

export async function encodeSetupWire(payload: SetupPayload): Promise<string> {
  const json = canonicalJson(payload);
  const raw = new TextEncoder().encode(json);
  if (typeof CompressionStream === "function") {
    try {
      const deflated = await pipeBytes(raw, new CompressionStream("deflate-raw"));
      const packed = `RD1.z.${bytesToBase64Url(deflated)}`;
      const plain = `RD1.j.${bytesToBase64Url(raw)}`;
      return packed.length < plain.length ? packed : plain;
    } catch {
      /* fall through to the plain form */
    }
  }
  return `RD1.j.${bytesToBase64Url(raw)}`;
}

export async function decodeSetupWire(wire: string): Promise<SetupParseResult> {
  const text = wire.trim();
  if (text.startsWith("{")) return parseSetupPayload(text);
  const match = /^RD1\.([zj])\.([A-Za-z0-9_-]+)$/.exec(text);
  if (!match) return { ok: false, error: "That code is not a robotdriver setup." };
  const bytes = base64UrlToBytes(match[2]!);
  if (!bytes) return { ok: false, error: "That setup code is damaged." };
  try {
    const plain = match[1] === "z"
      ? await pipeBytes(bytes, new DecompressionStream("deflate-raw"))
      : bytes;
    return parseSetupPayload(new TextDecoder().decode(plain));
  } catch {
    return { ok: false, error: "That setup code could not be unpacked. Saved settings were left unchanged." };
  }
}

export function setupShareUrl(origin: string, wire: string): string {
  return `${origin.replace(/\/$/, "")}/#rd=${encodeURIComponent(wire)}`;
}

/** Prefer one QR. Split only when the share link would be hard to scan. */
export function setupShareCodes(origin: string, wire: string, transferId: string): string[] {
  const single = setupShareUrl(origin, wire);
  if (single.length <= QR_SINGLE_URL_CHARS) return [single];
  const overhead = setupShareUrl(origin, "RD1C.1.1.xxxxxxxxxxxx.").length;
  const size = Math.max(240, QR_SINGLE_URL_CHARS - overhead);
  return chunkWire(wire, size, transferId).map((chunk) => setupShareUrl(origin, chunk));
}

export function wireFromScan(text: string): string {
  const trimmed = text.trim();
  const hash = trimmed.includes("#rd=") ? trimmed.slice(trimmed.indexOf("#rd=") + 4) : "";
  if (hash) {
    try {
      return decodeURIComponent(hash);
    } catch {
      return hash;
    }
  }
  return trimmed;
}

export function chunkWire(wire: string, size = QR_CHUNK_CHARS, transferId = "setup"): string[] {
  if (wire.length <= size) return [wire];
  const id = transferId.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 12) || "setup";
  const parts: string[] = [];
  for (let offset = 0; offset < wire.length; offset += size) parts.push(wire.slice(offset, offset + size));
  return parts.map((part, index) => `RD1C.${index + 1}.${parts.length}.${id}.${part}`);
}

export interface ChunkProgress {
  done: boolean;
  wire?: string;
  received: number;
  total: number;
  error?: string;
}

export class SetupChunkBag {
  private id = "";
  private total = 0;
  private parts = new Map<number, string>();

  reset(): void {
    this.id = "";
    this.total = 0;
    this.parts.clear();
  }

  add(text: string): ChunkProgress {
    const wire = wireFromScan(text);
    if (!wire.startsWith("RD1C.")) {
      this.reset();
      return { done: true, wire, received: 1, total: 1 };
    }
    const match = /^RD1C\.(\d+)\.(\d+)\.([A-Za-z0-9_-]+)\.(.*)$/s.exec(wire);
    if (!match) return { done: false, received: this.parts.size, total: this.total, error: "That setup code chunk is damaged." };
    const index = Number(match[1]);
    const total = Number(match[2]);
    const id = match[3]!;
    const part = match[4]!;
    if (!Number.isInteger(index) || !Number.isInteger(total) || total < 1 || total > 40 || index < 1 || index > total) {
      return { done: false, received: this.parts.size, total: this.total, error: "That setup code chunk is damaged." };
    }
    if (this.id && this.id !== id) this.reset();
    this.id = id;
    this.total = total;
    this.parts.set(index, part);
    if (this.parts.size < total) return { done: false, received: this.parts.size, total };
    let joined = "";
    for (let i = 1; i <= total; i++) {
      const piece = this.parts.get(i);
      if (piece == null) return { done: false, received: this.parts.size, total };
      joined += piece;
    }
    this.reset();
    return { done: true, wire: joined, received: total, total };
  }
}

export interface SetupApplyTarget {
  store: KeyValueStore;
  savePreset?: (preset: MaterialPreset) => Promise<void>;
  saveJob?: (job: JobRecord) => Promise<void>;
}

/** Writes only after the payload has already been validated. Does not talk to the arm. */
export async function applySetupPayload(payload: SetupPayload, target: SetupApplyTarget): Promise<void> {
  const snapshot = readCalibrationRaw(target.store, payload.scope);
  const next: Partial<Record<CalibrationField, string | null>> = {};
  for (const field of CALIBRATION_FIELDS) {
    const key = FIELD_TO_CAL[field];
    if (!key) continue;
    const value = payload.calibration[key];
    if (value === undefined) next[field] = null;
    else if (typeof value === "number") next[field] = String(value);
    else next[field] = JSON.stringify(value);
  }
  try {
    writeCalibrationRaw(target.store, payload.scope, next);
    if (payload.presets && target.savePreset) {
      for (const preset of payload.presets) await target.savePreset(clampPreset({ ...preset, builtin: false }));
    }
    if (payload.jobs && target.saveJob) {
      for (const job of payload.jobs) await target.saveJob(job);
    }
  } catch (error) {
    writeCalibrationRaw(target.store, payload.scope, snapshot);
    throw error;
  }
}

export function calibrationSummary(payload: SetupPayload): string {
  const bits: string[] = [];
  bits.push(payload.scope === "mock" ? "Mock arm setup" : "Real arm setup");
  bits.push(payload.calibration.matFit ? "mat registered" : "no mat registration");
  if (payload.calibration.pointerS) bits.push(`pointer level ${payload.calibration.pointerS}`);
  if (payload.calibration.surfaceZ !== undefined) bits.push("surface height saved");
  if (payload.calibration.heightCal) bits.push("height calibration saved");
  if (payload.calibration.reference) bits.push("reference saved");
  if (payload.calibration.skew) bits.push("skew saved");
  if (payload.presets?.length) bits.push(`${payload.presets.length} preset${payload.presets.length === 1 ? "" : "s"}`);
  if (payload.jobs?.length) bits.push(`${payload.jobs.length} job${payload.jobs.length === 1 ? "" : "s"}`);
  return bits.join(" · ");
}
