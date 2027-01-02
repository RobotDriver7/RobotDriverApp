import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseCamClass, parseCamColor, parseCamFace, cameraClassAddCommand, cameraColorCommand } from "../src/lib/camera-ai";
import { AI_PROJECTS, LASER_PROJECTS } from "../src/lib/learn-projects";
import { BUILTIN_PRESETS, LASER_MODULE } from "../src/lib/materials";
import { MockArmPort } from "../src/lib/mock-arm";

const bridge = readFileSync(new URL("../public/camera/bridge.py", import.meta.url), "utf8");
const ai = readFileSync(new URL("../public/camera/rd_ai.py", import.meta.url), "utf8");
const link = readFileSync(new URL("../public/camera/rd_link.py", import.meta.url), "utf8");
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");

describe("learn projects and camera AI", () => {
  it("groups at least 10 laser and 10 AI projects with deep links", () => {
    expect(LASER_PROJECTS.length).toBeGreaterThanOrEqual(10);
    expect(AI_PROJECTS.length).toBeGreaterThanOrEqual(10);
    expect(LASER_MODULE.opticalPowerW).toBe(2.5);
    for (const project of LASER_PROJECTS) {
      const preset = BUILTIN_PRESETS.find((item) => item.id === project.presetId);
      expect(preset, project.id).toBeTruthy();
      expect(preset!.powerPercent).toBeGreaterThan(0);
      expect(project.simMaterial).toBeTruthy();
      expect(project.icon).toBeTruthy();
      expect(project.minutes).toBeGreaterThan(0);
    }
    for (const project of AI_PROJECTS) {
      expect(project.icon).toBeTruthy();
      expect(project.minutes).toBeGreaterThan(0);
    }
    const features = new Set(AI_PROJECTS.map((project) => project.feature));
    expect(features).toEqual(new Set(["shape", "color", "face", "teach", "coin"]));
    expect(html).toMatch(/id="learn-laser-projects"/);
    expect(html).toMatch(/id="learn-ai-projects"/);
    expect(html).toMatch(/id="laser-projects-link"/);
    expect(html).toMatch(/id="ai-projects-link"/);
    expect(html).toMatch(/id="tab-ai"/);
    expect(main).toMatch(/openLaserProject/);
    expect(main).toMatch(/openAiProject/);
    expect(main).toMatch(/prefillSimBurn/);
    expect(main).toMatch(/data-root='ai'/);
    expect(main).toMatch(/data-root='laser'/);
    expect(main).toMatch(/learn-laser-projects/);
  });

  it("runs color, face, and teach on the camera software without a kmodel", () => {
    expect(bridge).toMatch(/BRIDGE_VERSION = 30/);
    expect(bridge).toMatch(/CAMCOLOR/);
    expect(bridge).toMatch(/CAMFACE/);
    expect(bridge).toMatch(/CAMCLASS/);
    expect(bridge.length).toBeLessThan(20000);
    expect(bridge).toMatch(/rd_ai/);
    expect(ai).toMatch(/find_blobs/);
    expect(ai).toMatch(/CAMCO/);
    expect(ai).toMatch(/CAMFA/);
    expect(ai).toMatch(/CAMCI/);
    expect(ai).not.toMatch(/\.kmodel|load_kmodel|KPU/);
    expect(link).toMatch(/CAMCOLOR/);
    expect(link).toMatch(/CAMFACE/);
    expect(link).toMatch(/CAMCLASS/);
    expect(parseCamColor("M118 P0 CAMCO red 84 48 36 70 54")?.label).toBe("red");
    expect(parseCamFace("CAMFA face 78 96 70 64 80")?.label).toBe("face");
    expect(parseCamClass("CAMCI open_hand 81")?.label).toBe("open hand");
    expect(cameraColorCommand("red")).toBe("M118 P0 CAMCOLOR red");
    expect(cameraClassAddCommand("open hand")).toBe("M118 P0 CAMCLASS ADD open_hand");
  });

  it("answers camera AI commands from the mock arm", async () => {
    const port = new MockArmPort("bridge");
    const lines: string[] = [];
    await port.start((chunk) => lines.push(new TextDecoder().decode(chunk)), () => undefined);
    const write = (text: string) => port.write(new TextEncoder().encode(text));
    await write("M118 P0 CAMCOLOR red\n");
    await write("M118 P0 CAMFACE\n");
    await write("M118 P0 CAMCLASS CLEAR\n");
    await write("M118 P0 CAMCLASS ADD circle\n");
    await write("M118 P0 CAMCLASS RUN\n");
    await new Promise((resolve) => setTimeout(resolve, 30));
    const text = lines.join("");
    expect(text).toMatch(/CAMCO red/);
    expect(text).toMatch(/CAMFA face/);
    expect(text).toMatch(/CAMACK class circle 1/);
    expect(text).toMatch(/CAMCI circle 81/);
    await port.close();
  });
});
