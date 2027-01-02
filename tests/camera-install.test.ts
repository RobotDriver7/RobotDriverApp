import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  cameraBackupPaths,
  cameraFileHashScript,
  cameraListScript,
  chooseCameraRoot,
  fnv1a,
  parseCameraListings,
  relocateCameraSource,
} from "../src/lib/camera-repl";
import { MockCameraPort } from "../src/lib/mock-camera";
import { RawRepl, enterRaw, execRaw, readCameraFile, removeCameraFile, renameCameraFile, verifyCameraFile, writeCameraFile } from "../src/lib/camera-repl";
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
    expect(html).toMatch(/Scan looks for the arm/);
    expect(html).toMatch(/id="install-bridge"/);
    expect(html).toMatch(/id="camera-check"/);
    expect(html).toMatch(/Restore original camera software/);
    expect(html).toMatch(/Download bridge files/);
    expect(html).toMatch(/Unplug the camera/);
    expect(html).toMatch(/Put the camera back/);
    expect(html).not.toMatch(/1\. Unplug the camera/);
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
    expect(bridge).toMatch(/BRIDGE_VERSION = 30/);
    expect(bridge).toMatch(/set_color/);
    expect(bridge).not.toMatch(/register\(4/);
    expect(bridge).not.toMatch(/register\(5/);
    expect(bridge).toMatch(/CAMSHAPE/);
    expect(bridge).toMatch(/CAMTPL/);
    expect(bridge).toMatch(/RDCAM READY/);
    expect(bridge).toMatch(/UART\.repl_uart/);
    expect(bridge).toMatch(/UART1/);
    expect(bridge).not.toMatch(/UART2/);
    expect(bridge).toMatch(/ensure_led/);
    expect(main).toMatch(/import bridge/);
    expect(html).toMatch(/id="plug-retry"/);
    expect(html).toMatch(/id="plug-restore"/);
    expect(html).toMatch(/id="teach-projects"/);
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
    expect(readFileSync(new URL("../src/lib/camera-repl.ts", import.meta.url), "utf8")).toMatch(/os\.sync\(\)/);
    expect(readFileSync(new URL("../src/lib/camera-install.ts", import.meta.url), "utf8")).toMatch(/confirmCameraFilesPersisted/);
    expect(fnv1a(bridge)).toHaveLength(8);
    expect(cameraFileHashScript("/flash/bridge.py")).toMatch(/2166136261/);
    expect(cameraListScript()).toMatch(/\/flash/);
  }, 40000);

  it("backs up an sd-only camera and skips a missing /flash root", async () => {
    const listings = parseCameraListings("/|sd\n/flash|ERR [Errno 2] ENOENT\n/sd|main.py,boot.py,notes.txt");
    expect(chooseCameraRoot(listings)).toBe("/sd");
    expect(cameraBackupPaths(listings)).toEqual(["/sd/main.py", "/sd/boot.py", "/sd/notes.txt"]);
    expect(relocateCameraSource("open('/flash/bridge.py')", "/sd")).toBe("open('/sd/bridge.py')");

    const port = new MockCameraPort("print('sd main')\n", true, "/sd");
    port.files.set("/sd/notes.txt", "keep\n");
    const repl = new RawRepl(port);
    await port.start((chunk) => repl.feed(chunk));
    await enterRaw(repl, { fast: true });
    await expect(readCameraFile(repl, "/flash/main.py", true)).rejects.toThrow(/ENOENT/);
    const listing = await execRaw(repl, cameraListScript(), 8000, true);
    const discovered = parseCameraListings(listing);
    expect(discovered.find((item) => item.path === "/flash")?.ok).toBe(false);
    expect(chooseCameraRoot(discovered)).toBe("/sd");
    const backup = await readCameraFile(repl, "/sd/main.py", true);
    expect(backup).toContain("sd main");
    expect(await readCameraFile(repl, "/sd/boot.py", true)).toContain("mock boot");
    expect(await readCameraFile(repl, "/sd/notes.txt", true)).toContain("keep");
  }, 40000);

  it("lists before each file op, creates a missing directory, and ignores a missing rename or remove", async () => {
    const port = new MockCameraPort("print('stock main')\n");
    const repl = new RawRepl(port);
    await port.start((chunk) => repl.feed(chunk));
    await enterRaw(repl, { fast: true });
    await writeCameraFile(repl, "/flash/rdbox/note.txt", "kept\n", true);
    expect(port.files.get("/flash/rdbox/note.txt")).toBe("kept\n");
    await removeCameraFile(repl, "/flash/boot.py.rdnew", true);
    await renameCameraFile(repl, "/flash/boot.py.bak", "/flash/boot.py", true);
    expect(port.files.get("/flash/boot.py")).toContain("mock boot");
    expect(await readCameraFile(repl, "/flash/rdbox/note.txt", true)).toBe("kept\n");
  }, 40000);

  it("names the failing camera path when a write returns ENOENT", async () => {
    const port = new MockCameraPort("print('stock main')\n");
    port.rejectWriteNames = ["boot.py"];
    const repl = new RawRepl(port);
    await port.start((chunk) => repl.feed(chunk));
    await enterRaw(repl, { fast: true });
    await expect(writeCameraFile(repl, "/flash/boot.py", "repl = 1\n", true)).rejects.toThrow(/\/flash\/boot\.py/);
  }, 40000);

  it("builds a zip and keeps stop commands aimed at the arm", async () => {
    const blob = zipStore([{ name: "README.md", text: "bridge" }]);
    expect(blob.size).toBeGreaterThan(40);
    expect(cameraJobStopLines().slice(0, 2)).toEqual(["M1601 S0", "M4100"]);
  });
});
