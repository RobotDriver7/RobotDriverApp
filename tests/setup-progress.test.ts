import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cameraSetupSteps, markStep } from "../src/lib/setup-assistant";
import { formatSetupProgress, holdSetupProgress, parsePartProgress, setupProgress, shortSetupLine } from "../src/lib/setup-progress";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
const plugin = readFileSync(new URL("../android/app/src/main/java/bot/grok/robotdriver/RobotDriverLinkPlugin.java", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");

describe("camera setup progress", () => {
  it("puts the percent and step inside the progress label", () => {
    expect(formatSetupProgress(62, 3, 6)).toBe("62% · Step 3/6");
    let steps = cameraSetupSteps(true);
    steps = markStep(steps, "open", "done");
    steps = markStep(steps, "repl", "done");
    steps = markStep(steps, "version", "active");
    const progress = setupProgress(steps);
    expect(progress.label).toMatch(/^\d+% · Step 3\/\d+$/);
    expect(progress.step).toBe(3);
    const writing = setupProgress(markStep(steps, "install", "active"), parsePartProgress("Writing camera software, part 5 of 10…"));
    expect(writing.percent).toBeGreaterThan(progress.percent);
  });

  it("never lowers progress when a probe retries or the watcher loops", () => {
    let steps = cameraSetupSteps(true);
    let peak = 0;
    const seen: number[] = [];
    const note = (part?: { done: number; total: number } | null) => {
      peak = holdSetupProgress(peak, setupProgress(steps, part).percent);
      seen.push(peak);
    };
    steps = markStep(steps, "open", "active");
    note({ done: 1, total: 4 });
    note({ done: 0, total: 4 });
    steps = markStep(steps, "open", "done");
    steps = markStep(steps, "repl", "done");
    steps = markStep(steps, "version", "done");
    steps = markStep(steps, "install", "active");
    note({ done: 2, total: 10 });
    steps = markStep(steps, "install", "fail");
    steps = cameraSetupSteps(true);
    steps = markStep(steps, "open", "active");
    note({ done: 1, total: 4 });
    steps = markStep(steps, "open", "done");
    steps = markStep(steps, "install", "active");
    note({ done: 4, total: 10 });
    steps = markStep(steps, "install", "done");
    steps = markStep(steps, "done", "done");
    note();
    for (let i = 1; i < seen.length; i++) expect(seen[i]).toBeGreaterThanOrEqual(seen[i - 1]!);
    expect(main).toMatch(/holdSetupProgress/);
    expect(main).toMatch(/retry \$\{attempt\}/);
    expect(setupProgress(markStep(cameraSetupSteps(true), "install", "active"), { done: 5, total: 10 }).percent)
      .toBeGreaterThan(setupProgress(markStep(cameraSetupSteps(true), "open", "active")).percent);
  });

  it("keeps setup details short on the sheet and full in Diagnostics", () => {
    expect(shortSetupLine("Open the camera")).toBe("Open the camera");
    expect(shortSetupLine("x".repeat(90)).endsWith("…")).toBe(true);
    expect(html).toMatch(/id="setup-chip"/);
    expect(html).toMatch(/id="plug-progress"/);
    expect(html).toMatch(/id="setup-detail-log"/);
    expect(html).toMatch(/Leave the camera on the arm if setup can update it there/);
    expect(html).not.toMatch(/1\. Unplug the camera/);
    expect(main).toMatch(/closeSetupAssistant/);
    expect(main).toMatch(/if \(!plugBusy\)/);
    expect(main).toMatch(/openTool\("camera"\)/);
    expect(main).toMatch(/camera-backup[\s\S]*beginCameraWork/);
    expect(css).toMatch(/white-space:\s*nowrap/);
    expect(css).toMatch(/\.setup-bar\s*\{[^}]*display:\s*block/);
    expect(css).toMatch(/\.setup-chip\s*\{[^}]*width:\s*100%/);
    expect(plugin).toMatch(/FLAG_KEEP_SCREEN_ON/);
    expect(plugin).toMatch(/setKeepScreenOn/);
  });
});
