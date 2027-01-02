import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ADVANCED_KEY, friendlyDiagLine, friendlyUserStatus, fullTechnicalReport, readAdvanced, writeAdvanced } from "../src/lib/advanced";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");

describe("advanced mode", () => {
  it("stays off by default and lives on Help", () => {
    expect(html).toMatch(/id="advanced-toggle"/);
    expect(html).toMatch(/Advanced/);
    expect(html).toMatch(/huenit-advanced/);
    expect(css).toMatch(/html:not\(\[data-advanced="on"\]\) \.advanced-only/);
    expect(readAdvanced({ getItem: () => null })).toBe(false);
    const store = new Map<string, string>();
    writeAdvanced(true, { setItem: (key, value) => { store.set(key, value); } });
    expect(store.get(ADVANCED_KEY)).toBe("1");
  });

  it("hides baud, ports, console, and raw setup detail until Advanced is on", () => {
    expect(html).toMatch(/id="baud-pick"/);
    expect(html).toMatch(/Show all serial ports/);
    expect(html).toMatch(/id="console"/);
    expect(html).toMatch(/id="manual-cmd"/);
    expect(html).toMatch(/class="[^"]*advanced-only[^"]*"[\s\S]*id="baud-pick"|id="baud-pick"[\s\S]*advanced-only|advanced-only[\s\S]*id="baud"/);
    expect(html).toMatch(/id="plug-result-heard"[^>]*advanced-only|advanced-only[^>]*id="plug-result-heard"/);
    expect(html).toMatch(/id="tab-manual"[^>]*advanced-only|advanced-only[^>]*id="tab-manual"/);
  });

  it("shows plain status while the report keeps the technical log", () => {
    expect(friendlyUserStatus("Installing camera update.")).toBe("Updating camera…");
    expect(friendlyUserStatus("Installed, launch sent.")).toBe("Camera updated");
    expect(friendlyUserStatus("Opening the camera serial port at 1500000 baud")).toBe("Connecting to camera…");
    expect(friendlyUserStatus("The boot write failed. OSError: [Errno 2] ENOENT /flash/boot.py")).toMatch(/did not finish/);
    expect(friendlyUserStatus('Camera did not answer "raw REPL". Command: Ctrl-B, Ctrl-C, Ctrl-A, wait "raw REPL".')).toMatch(/Command:/);
    expect(friendlyUserStatus("Installed, launch sent.", true)).toBe("Installed, launch sent.");
    expect(friendlyDiagLine("02:36:06Z · App 1.34 · Camera v23 · failed · Step Install update")).toBe("Setup did not finish");
    const report = fullTechnicalReport({
      setup: "Writing /flash/boot.py",
      bluetooth: "notify 12 bytes",
      camera: "VID:PID 0403:6015",
    });
    expect(report).toContain("/flash/boot.py");
    expect(report).toContain("0403:6015");
    expect(main).toMatch(/friendlyUserStatus/);
    expect(main).toMatch(/fullTechnicalReport/);
    expect(main).toMatch(/Installed, launch sent/);
  });
});
