import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { alignObjects, CanvasHistory, emptyCanvas, flattenCanvas, makeObject, moveObject, objectBounds, snapValue } from "../src/lib/canvas-doc";
import { layoutMap, matToScreen } from "../src/lib/canvas-panel";
import { canvasToGcode } from "../src/lib/canvas-job";
import { duplicateLibraryProject, listProjects, parseProjectFile, projectFile, saveLibraryProject } from "../src/lib/project-library";
import { fillPolylines } from "../src/lib/vector-fill";
import { rasterToGcode, tonePhotoPixels } from "../src/lib/image-gcode";
import { setLaserDialect } from "../src/lib/laser";
import { arcPolylines } from "../src/lib/design-tools";

const square = [{ points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }, { x: 0, y: 0 }] }];

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

describe("layout canvas", () => {
  it("keeps a moved object in a new place on the mat view", () => {
    const map = layoutMap(640, 520);
    const object = makeObject("text", square, 40, 40, { x: 80, y: 50 });
    const before = matToScreen(map, objectBounds(object).minX, objectBounds(object).minY);
    moveObject(object, 90, 50, 1);
    const after = matToScreen(map, objectBounds(object).minX, objectBounds(object).minY);
    expect(after.x).toBeGreaterThan(before.x + 5);
    expect(html).toMatch(/class="layout-toolbar"/);
    expect(html).toMatch(/class="nudge-pad"/);
    expect(html).toMatch(/id="canvas-center"/);
    expect(html).toMatch(/Laser settings/);
    expect(html).not.toMatch(/>Space across</);
  });

  it("snaps, aligns, undoes, and fills a closed shape", () => {
    expect(snapValue(12, 5)).toBe(10);
    const doc = emptyCanvas();
    const first = makeObject("a", square, 10, 10, { x: 0, y: 0 });
    const second = makeObject("b", square, 10, 10, { x: 30, y: 4 });
    doc.objects.push(first, second);
    moveObject(first, 2, 3, 1);
    expect(first.x).toBe(2);
    alignObjects(doc, "bottom");
    expect(first.y).toBe(second.y);
    const history = new CanvasHistory();
    history.push(doc);
    second.x = 80;
    const undone = history.undo(doc);
    expect(undone?.objects[1]?.x).toBe(30);
    const filled = fillPolylines(square, { intervalMm: 2, angleDeg: 0, bidirectional: true, overscanMm: 0.5 });
    expect(filled.length).toBeGreaterThan(2);
    expect(flattenCanvas(doc).lines.length).toBeGreaterThan(0);
  });

  it("writes per-layer power and keeps a shared project file", () => {
    setLaserDialect("huenit");
    const doc = emptyCanvas();
    doc.objects.push(
      makeObject("cut", square, 10, 10, { powerPercent: 40, speedMmMin: 900, passes: 2, mode: "line" }),
      makeObject("mark", square, 10, 10, { x: 20, powerPercent: 70, speedMmMin: 1800, mode: "fill", fillIntervalMm: 2 }),
    );
    const gcode = canvasToGcode(doc, { centerX: 0, centerY: 180, widthMm: 40, heightMm: 20, rotationDeg: 0 }, { scale: "s1000", travelFeed: 3000, z: 1, zStepMm: 0 });
    expect(gcode).toMatch(/LAYER cut/);
    expect(gcode).toMatch(/M1601 S400/);
    expect(gcode).toMatch(/M1601 S700/);
    const store = new Map<string, string>();
    const memory = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => { store.set(key, value); },
    } as Storage;
    saveLibraryProject({ id: "one", name: "Badge", savedAt: 1, objects: doc.objects }, memory);
    const copy = duplicateLibraryProject("one", memory);
    expect(copy?.name).toBe("Badge copy");
    expect(listProjects(memory)).toHaveLength(2);
    const parsed = parseProjectFile(projectFile(listProjects(memory)[0]!));
    expect(parsed?.objects.length).toBe(2);
  });

  it("scans a photo on an angle and tones midtones", () => {
    setLaserDialect("huenit");
    const pixels = new Uint8ClampedArray(8 * 8 * 4);
    for (let i = 0; i < pixels.length; i += 4) {
      pixels[i] = 40;
      pixels[i + 1] = 40;
      pixels[i + 2] = 40;
      pixels[i + 3] = 255;
    }
    const toned = tonePhotoPixels(pixels, 8, 8, { gamma: 1.6, sharpen: 0.4, contrast: 10 });
    expect(toned[0]).toBeLessThan(40);
    const gcode = rasterToGcode(pixels, 8, 8, {
      placement: { centerX: 0, centerY: 180, widthMm: 16, heightMm: 16, rotationDeg: 0 },
      power: 0.5,
      scale: "s1000",
      feed: 1200,
      travelFeed: 3000,
      z: 1,
      threshold: 140,
      mode: "threshold",
      lineIntervalMm: 2,
      scanAngleDeg: 30,
      bidirectional: false,
      overscanMm: 0.4,
    });
    expect(gcode).toMatch(/G1 X/);
    const bent = arcPolylines(square, 10, 10, 30);
    expect(bent.width).toBeGreaterThan(4);
  });
});
