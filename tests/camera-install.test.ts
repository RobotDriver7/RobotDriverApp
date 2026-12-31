import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fnv1a, cameraFileHashScript } from "../src/lib/camera-repl";
import { MockCameraPort } from "../src/lib/mock-camera";
import { RawRepl, enterRaw, readCameraFile, verifyCameraFile, writeCameraFile } from "../src/lib/camera-repl";
import { zipStore } from "../src/lib/zip-store";
import { cameraJobStopLines } from "../src/lib/camera-job";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const bridge = readFileSync(new URL("../public/camera/bridge.py", import.meta.url), "utf8");
const main = readFileSync(new URL("../public/camera/main.py", import.meta.url), "utf8");

describe("camera bridge installer", () => {
  it("ships the guided installer, backup, restore, version check, and zip download", () => {
    expect(html).toMatch(/data-tools="camera"/);
    expect(html).toMatch(/id="camera-connect"/);
    expect(html).toMatch(/id="camera-backup"/);
    expect(html).toMatch(/id="ble-scan-connect"/);
    expect(html).toMatch(/Connect now/);
    expect(html).toMatch(/Scan only lists characteristics/);
    expect(html).toMatch(/id="install-bridge"/);
    expect(html).toMatch(/id="camera-check"/);
    expect(html).toMatch(/Restore original camera software/);
    expect(html).toMatch(/Download bridge files/);
    expect(html).toMatch(/1\. Unplug the camera/);
    expect(html).toMatch(/3\. Put the camera back/);
    expect(html).toMatch(/id="show-tutorial"/);
    expect(html).toMatch(/About & credits/);
    expect(html).toMatch(/HUECAM/);
    expect(html).toMatch(/Use the Android app or a PC/);
    expect(html).toMatch(/watch the frame trace/);
    expect(html).not.toMatch(/<p class="eyebrow">HUENIT<\/p>/);
    expect(bridge).toMatch(/CAMFIND/);
    expect(bridge).toMatch(/CAMJOB/);
    expect(bridge).toMatch(/CAMREG/);
    expect(bridge).toMatch(/CAMPONG/);
    expect(bridge).toMatch(/BRIDGE_VERSION = 3/);
    expect(main).toMatch(/bridge\.py/);
  });

  it("backs up, writes, and verifies files on the mock camera", async () => {
    const port = new MockCameraPort("print('stock main')\n");
    const repl = new RawRepl(port);
    await port.start((chunk) => repl.feed(chunk));
    await enterRaw(repl, { fast: true });
    const backup = await readCameraFile(repl, "/flash/main.py", true);
    expect(backup).toContain("stock main");
    await writeCameraFile(repl, "/flash/bridge.py", bridge, true);
    await verifyCameraFile(repl, "/flash/bridge.py", bridge, true);
    await writeCameraFile(repl, "/flash/main.py", main, true);
    await verifyCameraFile(repl, "/flash/main.py", main, true);
    expect(port.files.get("/flash/bridge.py")).toBe(bridge);
    expect(fnv1a(bridge)).toHaveLength(8);
    expect(cameraFileHashScript("/flash/bridge.py")).toMatch(/2166136261/);
  }, 40000);

  it("builds a zip and keeps stop commands aimed at the arm", async () => {
    const blob = zipStore([{ name: "README.md", text: "bridge" }]);
    expect(blob.size).toBeGreaterThan(40);
    expect(cameraJobStopLines().slice(0, 2)).toEqual(["M1601 S0", "M4100"]);
  });
});
