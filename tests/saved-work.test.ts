import { describe, expect, it } from "vitest";
import { zipRead, zipStore } from "../src/lib/zip-store";
import {
  focusResultsFile,
  parseFocusResultsFile,
  parsePresetsFile,
  parseTeachModelFile,
  presetsFile,
  projectDownloadName,
  readFocusResults,
  saveFocusResult,
  savedWorkKind,
  teachModelFile,
} from "../src/lib/saved-work";
import { parseProjectFile, projectFile } from "../src/lib/project-library";
import type { MaterialPreset } from "../src/lib/materials";

const preset: MaterialPreset = {
  id: "mine",
  name: "Basswood",
  builtin: false,
  powerPercent: 42,
  speedMmMin: 900,
  passes: 1,
  lineIntervalMm: 0.15,
  notes: "Tuned",
  focusZ: 12.4,
};

describe("saved work files", () => {
  it("round-trips a project, presets, focus results, and a trained model", () => {
    const project = projectFile({
      id: "p1",
      name: "Star",
      savedAt: 1,
      objects: [],
    });
    expect(projectDownloadName("Star cut")).toBe("Star-cut.robotdriver");
    expect(savedWorkKind(project)).toBe("project");
    expect(parseProjectFile(project)?.name).toBe("Star");

    const presets = presetsFile([preset, { ...preset, id: "paper", name: "Paper", builtin: true }]);
    expect(savedWorkKind(presets)).toBe("presets");
    expect(parsePresetsFile(presets)?.map((row) => row.name)).toEqual(["Basswood"]);

    const focus = focusResultsFile([{
      id: "f1",
      savedAt: 2,
      presetId: "mine",
      presetName: "Basswood",
      square: 3,
      label: "Z 12.4",
      variable: "z",
      focusZ: 12.4,
      powerPercent: 42,
      speedMmMin: 900,
    }]);
    expect(savedWorkKind(focus)).toBe("focus");
    expect(parseFocusResultsFile(focus)?.[0]?.focusZ).toBe(12.4);

    const weights = new TextEncoder().encode("[{\"shape\":[2],\"values\":[1,2]}]").buffer;
    const model = teachModelFile({ classes: ["workpiece", "mat corner"], weights, accuracy: 0.8, trainedAt: 3 });
    expect(savedWorkKind(model)).toBe("model");
    const restored = parseTeachModelFile(model);
    expect(restored?.classes).toEqual(["workpiece", "mat corner"]);
    expect(new TextDecoder().decode(restored!.weights)).toMatch(/values/);
  });

  it("remembers focus results and reads a stored zip", async () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => { store.set(key, value); },
    };
    saveFocusResult({
      id: "f1",
      savedAt: 1,
      presetId: "mine",
      presetName: "Basswood",
      focusZ: 11,
      powerPercent: 40,
      speedMmMin: 800,
    }, storage);
    expect(readFocusResults(storage)[0]?.focusZ).toBe(11);
    const zip = zipStore([{ name: "note.txt", text: "HUENIT" }]);
    const entries = await zipRead(await zip.arrayBuffer());
    expect(entries[0]?.name).toBe("note.txt");
    expect(new TextDecoder().decode(entries[0]!.bytes)).toBe("HUENIT");
  });
});
