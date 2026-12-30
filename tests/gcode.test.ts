import { describe, expect, it } from "vitest";
import { parseGcode, stripGcodeLine } from "../src/lib/gcode";

describe("gcode parsing", () => {
  it("strips comments, checksums, and line numbers", () => {
    expect(stripGcodeLine("N12 G1 X10 Y20 ; move")).toBe("G1 X10 Y20");
    expect(stripGcodeLine("G0 X1 (rapid) *5A")).toBe("G0 X1");
    expect(stripGcodeLine("   ")).toBe("");
  });

  it("keeps executable lines and warns about G28", () => {
    const parsed = parseGcode("; header\nG21\n\nG28\nG1 X0 Y180\n");
    expect(parsed.commands.map((item) => item.command)).toEqual(["G21", "G28", "G1 X0 Y180"]);
    expect(parsed.skippedLineCount).toBe(2);
    expect(parsed.warnings[0]).toMatch(/G28/);
  });
});
