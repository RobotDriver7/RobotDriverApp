import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

describe("local diagnostics", () => {
  it("keeps reports on the phone and does not ship a diagnostics backend", () => {
    expect(html).toMatch(/Email report/);
    expect(html).toMatch(/cam-report-share/);
    expect(html).not.toMatch(/Share diagnostics/);
    expect(html).not.toMatch(/owner-unlock/);
    expect(html).not.toMatch(/owner code/i);
    expect(existsSync(new URL("../cursor-app.json", import.meta.url))).toBe(false);
    expect(existsSync(new URL("../api/diag.js", import.meta.url))).toBe(false);
    expect(existsSync(new URL("../server/diag.mjs", import.meta.url))).toBe(false);
    expect(existsSync(new URL("../src/lib/telemetry.ts", import.meta.url))).toBe(false);
  });
});
