import { describe, expect, it } from "vitest";
import { calibrationKey, readCalibrationRaw, type KeyValueStore } from "../src/lib/setup-store";
import {
  applySetupPayload,
  buildSetupPayload,
  chunkWire,
  decodeSetupWire,
  encodeSetupWire,
  parseSetupPayload,
  sealPayload,
  SetupChunkBag,
  setupShareCodes,
  setupShareUrl,
  wireFromScan,
  type SetupPayload,
} from "../src/lib/setup-transfer";
import type { MatFit } from "../src/lib/mat-pose";

class MemoryStore implements KeyValueStore {
  private data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.has(key) ? this.data.get(key)! : null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
  snapshot(): Record<string, string> {
    return Object.fromEntries(this.data);
  }
}

const sampleFit: MatFit = {
  pose: {
    origin: { x: 12.5, y: 140.25 },
    angleDeg: 1.5,
    scale: 1.002,
    points: [
      { inchX: 0, inchY: 0, arm: { x: 12.5, y: 140.25 }, z: 0 },
      { inchX: 8, inchY: 0, arm: { x: 215.4, y: 142.1 }, z: 0.1 },
      { inchX: 8, inchY: 6, arm: { x: 214.8, y: 294.2 }, z: 0 },
      { inchX: 0, inchY: 6, arm: { x: 11.9, y: 292.6 }, z: -0.1 },
    ],
  },
  residuals: [],
  rmsMm: 0.32,
  scale: 1.002,
  widthMm: 203.1,
  heightMm: 152.4,
  ok: true,
  message: "Mat fit saved.",
};

function seedReal(store: MemoryStore): void {
  store.setItem("huenit-mat-fit", JSON.stringify(sampleFit));
  store.setItem("huenit-pointer-s", "2");
  store.setItem("huenit-pointer-threshold", "2");
  store.setItem("huenit-surface-z", "1.25");
  store.setItem("huenit-reference", JSON.stringify({ x: 10, y: 180, z: 0 }));
  store.setItem("huenit-theme", "light");
}

describe("setup transfer", () => {
  it("round-trips a real calibration through the compressed wire and a share link", async () => {
    const store = new MemoryStore();
    seedReal(store);
    const payload = await buildSetupPayload(store, { scope: "real", now: 1_700_000_000_000 });
    const wire = await encodeSetupWire(payload);
    expect(wire.startsWith("RD1.")).toBe(true);
    const url = setupShareUrl("https://robotdriver.apps.grok.bot", wire);
    expect(url.startsWith("https://robotdriver.apps.grok.bot/#rd=")).toBe(true);
    expect(url.includes("?")).toBe(false);
    expect(setupShareCodes("https://robotdriver.apps.grok.bot", wire, payload.checksum)).toEqual([url]);
    const decoded = await decodeSetupWire(wireFromScan(url));
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;
    expect(decoded.payload.scope).toBe("real");
    expect(decoded.payload.calibration.pointerS).toBe(2);
    expect(decoded.payload.calibration.surfaceZ).toBe(1.25);
    expect((decoded.payload.calibration.matFit as MatFit).rmsMm).toBe(0.32);
    expect(decoded.payload.checksum).toBe(payload.checksum);
  });

  it("keeps mock calibration out of the real keys", async () => {
    const store = new MemoryStore();
    seedReal(store);
    store.setItem(calibrationKey("mock", "mat-fit"), JSON.stringify({ ...sampleFit, rmsMm: 0.9 }));
    store.setItem(calibrationKey("mock", "pointer-s"), "1");
    const mock = await buildSetupPayload(store, { scope: "mock", now: 2 });
    expect(mock.scope).toBe("mock");
    expect(mock.calibration.pointerS).toBe(1);
    expect((mock.calibration.matFit as MatFit).rmsMm).toBe(0.9);

    const dest = new MemoryStore();
    seedReal(dest);
    const before = dest.snapshot();
    await applySetupPayload(mock, { store: dest });
    expect(dest.getItem("huenit-mat-fit")).toBe(before["huenit-mat-fit"]);
    expect(dest.getItem("huenit-pointer-s")).toBe("2");
    expect(dest.getItem("huenit-theme")).toBe("light");
    expect(JSON.parse(dest.getItem(calibrationKey("mock", "mat-fit"))!).rmsMm).toBe(0.9);
    expect(dest.getItem(calibrationKey("mock", "pointer-s"))).toBe("1");
  });

  it("rejects a bad checksum or version without changing saved settings", async () => {
    const store = new MemoryStore();
    seedReal(store);
    const payload = await buildSetupPayload(store, { scope: "real", now: 3 });
    const before = store.snapshot();

    const tampered = { ...payload, checksum: "0".repeat(64) };
    const badSum = await parseSetupPayload(JSON.stringify(tampered));
    expect(badSum.ok).toBe(false);
    if (!badSum.ok) expect(badSum.error).toMatch(/checksum/i);

    const wrongVersion = await sealPayload({
      kind: "robotdriver-setup",
      v: 1,
      scope: "real",
      savedAt: 3,
      calibration: payload.calibration,
    });
    const versioned = await parseSetupPayload(JSON.stringify({ ...wrongVersion, v: 2 }));
    expect(versioned.ok).toBe(false);

    const brokenFit = await sealPayload({
      kind: "robotdriver-setup",
      v: 1,
      scope: "real",
      savedAt: 3,
      calibration: { matFit: { pose: { origin: { x: 1 } } } },
    });
    const invalid = await parseSetupPayload(JSON.stringify(brokenFit));
    expect(invalid.ok).toBe(false);

    expect(store.snapshot()).toEqual(before);
  });

  it("replaces only the imported scope and leaves device preferences alone", async () => {
    const source = new MemoryStore();
    seedReal(source);
    const payload = await buildSetupPayload(source, {
      scope: "real",
      now: 4,
      includePresets: true,
      presets: [{
        id: "preset-bass",
        name: "Basswood",
        builtin: false,
        powerPercent: 60,
        speedMmMin: 1600,
        passes: 1,
        lineIntervalMm: 0.15,
        notes: "Light mark",
      }],
    });
    const dest = new MemoryStore();
    dest.setItem("huenit-mat-fit", JSON.stringify({ ...sampleFit, rmsMm: 9 }));
    dest.setItem("huenit-pointer-s", "5");
    dest.setItem("huenit-skew", JSON.stringify({ measured: { x: 0, y: 0 }, expected: { x: 1, y: 1 } }));
    dest.setItem("huenit-theme", "dark");
    dest.setItem(calibrationKey("mock", "pointer-s"), "3");
    const saved: string[] = [];
    await applySetupPayload(payload, {
      store: dest,
      savePreset: async (preset) => {
        saved.push(preset.id);
      },
    });
    expect(JSON.parse(dest.getItem("huenit-mat-fit")!).rmsMm).toBe(0.32);
    expect(dest.getItem("huenit-pointer-s")).toBe("2");
    expect(dest.getItem("huenit-skew")).toBeNull();
    expect(dest.getItem("huenit-theme")).toBe("dark");
    expect(dest.getItem(calibrationKey("mock", "pointer-s"))).toBe("3");
    expect(saved).toEqual(["preset-bass"]);
  });

  it("reassembles chunked codes and rejects a damaged chunk", async () => {
    const store = new MemoryStore();
    seedReal(store);
    const payload = await buildSetupPayload(store, { scope: "real", now: 5 });
    const wire = await encodeSetupWire(payload);
    const chunks = chunkWire(wire, 40, payload.checksum.slice(0, 12));
    expect(chunks.length).toBeGreaterThan(1);
    const bag = new SetupChunkBag();
    let last = bag.add(chunks[0]!);
    expect(last.done).toBe(false);
    for (const chunk of chunks.slice(1)) last = bag.add(chunk);
    expect(last.done).toBe(true);
    const decoded = await decodeSetupWire(last.wire!);
    expect(decoded.ok).toBe(true);

    const damaged = new SetupChunkBag();
    const bad = damaged.add("RD1C.1.2.abcd.oops");
    expect(bad.error || !bad.done).toBeTruthy();
  });

  it("does not treat an imported job as a command to run", async () => {
    const payload: SetupPayload = await sealPayload({
      kind: "robotdriver-setup",
      v: 1,
      scope: "real",
      savedAt: 6,
      calibration: { pointerS: 1 },
      jobs: [{
        id: "job-1",
        name: "Border",
        createdAt: 1,
        updatedAt: 1,
        thumbnail: "",
        sourceKind: "gcode",
        sourceName: "border.gcode",
        sourceText: "M1601 S50",
        finalGcode: "M1601 S50",
        placement: null,
        laserPower: 50,
        laserScale: "s1000",
        feed: 1200,
        passes: 1,
        lineIntervalMm: 0.15,
        materialPresetId: null,
      }],
    });
    const store = new MemoryStore();
    const jobs: string[] = [];
    await applySetupPayload(payload, {
      store,
      saveJob: async (job) => {
        jobs.push(job.finalGcode);
      },
    });
    expect(store.getItem("huenit-pointer-s")).toBe("1");
    expect(jobs).toEqual(["M1601 S50"]);
    expect(readCalibrationRaw(store, "mock")["pointer-s"]).toBeNull();
  });
});
