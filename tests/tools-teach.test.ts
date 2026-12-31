import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { contributionNote, contributionZip, teachExportZip, vocXml, yoloLine, type TeachSample } from "../src/lib/teach-dataset";
import { teachSweepPoses } from "../src/lib/teach-sweep";
import { defaultSampleMatPose } from "../src/lib/mat-pose";
import { GUIDED_PROJECTS, TOOL_CARDS, nextToolSuggestion, rememberTool, readRecentTools } from "../src/lib/tools-catalog";
import { reachable } from "../src/lib/envelope";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

function sample(): TeachSample {
  return {
    id: "a",
    createdAt: 1,
    width: 320,
    height: 240,
    jpeg: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]).buffer,
    boxes: [{ className: "workpiece", x: 32, y: 24, w: 64, h: 48 }],
    pose: { x: 0, y: 180, z: 60 },
    wristDeg: 0,
    lighting: "room",
    source: "mock",
  };
}

describe("tools home and teach", () => {
  it("ships the redesigned tools home, teach, and placement assist", () => {
    expect(html).toMatch(/id="tools-hero"/);
    expect(html).toMatch(/Try this next/);
    expect(html).toMatch(/Recently used/);
    expect(html).toMatch(/Guided projects/);
    expect(html).toMatch(/id="teach-card"/);
    expect(html).toMatch(/Teach \(AI\)|id="teach-train"/);
    expect(html).toMatch(/id="teach-share-optin"/);
    expect(html).toMatch(/Share my labeled images with the RobotDriver community model/);
    expect(html).toMatch(/id="teach-assist"/);
    expect(html).toMatch(/k210-model-conversion/);
    expect(html).not.toMatch(/class="tools-list"/);
    expect(TOOL_CARDS.some((card) => card.title === "Snowflake maker")).toBe(true);
    expect(TOOL_CARDS.some((card) => card.section === "Camera" && card.id === "live")).toBe(true);
    expect(GUIDED_PROJECTS.map((project) => project.title)).toEqual([
      "Your first snowflake",
      "Dial in copy paper",
      "Engrave a photo on wood",
    ]);
  });

  it("suggests a tool that has not been tried and remembers recent tools", () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => { store.set(key, value); },
    };
    expect(nextToolSuggestion([]).id).toBe("snowflake");
    rememberTool("snowflake", storage);
    rememberTool("focus", storage);
    expect(readRecentTools(storage)[0]).toBe("focus");
    expect(nextToolSuggestion(["snowflake", "focus"]).id).toBe("photo");
  });

  it("exports YOLO, Pascal VOC, and a community zip without uploading", async () => {
    const row = sample();
    expect(yoloLine(row.boxes[0]!, 320, 240, ["workpiece"])).toMatch(/^0 /);
    expect(vocXml(row, "0001.jpg")).toMatch(/<name>workpiece<\/name>/);
    const zip = teachExportZip([row], "both");
    const text = new TextDecoder().decode(new Uint8Array(await zip.arrayBuffer()));
    expect(text).toMatch(/manifest\.json/);
    expect(text).toMatch(/yolo\/labels\/0001\.txt/);
    expect(text).toMatch(/voc\/Annotations\/0001\.xml/);
    const shared = new TextDecoder().decode(new Uint8Array(await contributionZip([row]).arrayBuffer()));
    expect(shared).toMatch(/PRIVACY\.txt/);
    expect(contributionNote()).toMatch(/Nothing is uploaded automatically/);
  });

  it("builds a reachable camera sweep over the sample mat", () => {
    const poses = teachSweepPoses(defaultSampleMatPose().pose, 60);
    expect(poses.length).toBeGreaterThan(3);
    expect(poses.every((pose) => reachable(pose.x, pose.y, pose.z))).toBe(true);
    expect(new Set(poses.map((pose) => pose.z)).size).toBeGreaterThan(1);
  });
});
