import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { chooseTeachCamera } from "../src/lib/teach-camera";
import { TOOL_TOURS } from "../src/lib/tool-tours";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const manifest = readFileSync(new URL("../android/app/src/main/AndroidManifest.xml", import.meta.url), "utf8");

describe("teach camera choice", () => {
  it("uses the HUENIT camera or the mock camera, and never the phone camera", () => {
    expect(chooseTeachCamera({ huenitUsb: true, huenitBridge: false }).kind).toBe("huenit");
    expect(chooseTeachCamera({ huenitUsb: false, huenitBridge: true }).huenitOnly).toBe(true);
    expect(chooseTeachCamera({ huenitUsb: false, huenitBridge: false })).toEqual({
      kind: "none",
      label: "HUENIT camera not connected",
      huenitOnly: true,
    });
    expect(chooseTeachCamera({ huenitUsb: false, huenitBridge: false, mock: true })).toEqual({
      kind: "huenit",
      label: "Mock camera",
      huenitOnly: true,
    });
  });

  it("ships the Teach tutorial and model library without a phone camera fallback", () => {
    expect(html).toMatch(/id="teach-camera-source"/);
    expect(html).toMatch(/id="teach-model-list"/);
    expect(html).toMatch(/id="teach-model-name"/);
    expect(html).toMatch(/teach-huenit-only/);
    expect(TOOL_TOURS.teach?.map((step) => step.id)).toEqual(["teach-1", "teach-2", "teach-3", "teach-4", "teach-5"]);
    expect(TOOL_TOURS.teach?.[1]?.body).toMatch(/Capture photos freely/);
    expect(TOOL_TOURS.teach?.[2]?.body).toMatch(/type a label/);
    expect(html).toMatch(/id="teach-label-input"/);
    expect(html).toMatch(/id="teach-label-list"/);
    expect(html).toMatch(/Label selected/);
    expect(html).not.toMatch(/id="teach-class-seg"/);
    expect(TOOL_TOURS.teach?.[0]?.body).toMatch(/does not use the phone camera/);
    expect(html).not.toMatch(/Teach uses the phone camera/);
    expect(manifest).toMatch(/android.permission.CAMERA/);
  });
});
