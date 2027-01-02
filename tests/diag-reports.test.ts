import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  DIAG_REPORT_FOLDER,
  DIAG_REPORT_LIMIT,
  compactDiagSummary,
  formatDiagReport,
  rotateDiagReports,
  type DiagReport,
} from "../src/lib/diag-reports";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const plugin = readFileSync(new URL("../android/app/src/main/java/bot/grok/robotdriver/RobotDriverLinkPlugin.java", import.meta.url), "utf8");

function report(index: number): DiagReport {
  return {
    id: `report-${index}`,
    time: `2027-01-01T00:00:0${index}Z`,
    appVersion: "1.30",
    cameraVersion: "v20",
    result: "ready",
    failingStep: "",
    keyBytes: "CAMPONG",
    detail: `detail ${index}`,
  };
}

describe("diagnostics reports", () => {
  it("keeps the last 7 reports and drops the oldest", () => {
    let reports: DiagReport[] = [];
    for (let index = 1; index <= 8; index++) reports = rotateDiagReports(reports, report(index));
    expect(reports).toHaveLength(DIAG_REPORT_LIMIT);
    expect(reports[0]?.id).toBe("report-2");
    expect(reports[6]?.id).toBe("report-8");
    expect(compactDiagSummary(reports[6]!)).toContain("App 1.30");
    expect(formatDiagReport(reports[6]!)).toContain("detail 8");
  });

  it("copies one diagnostics entry when that entry is tapped", () => {
    const head = html.slice(html.indexOf("diag-report-head"), html.indexOf("diag-report-list"));
    expect(head).toContain("Diagnostics");
    expect(html).not.toContain('id="diag-report-copy"');
    expect(html).toContain("Tap a run to copy that line.");
    expect(html).toContain('id="diag-copy-toast"');
    expect(html).toContain("Full detail");
    const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
    expect(main).toContain("copyDiagEntry(line)");
    expect(main).not.toContain("formatDiagReport(currentDiagReport)");
  });

  it("stores reports in the public Documents folder that survives uninstall", () => {
    expect(DIAG_REPORT_FOLDER).toBe("Documents/RobotDriver/diagnostics");
    expect(plugin).toContain("Documents/RobotDriver/diagnostics/");
    expect(plugin).toContain("saveDiagReport");
    expect(plugin).toContain("RELATIVE_PATH");
  });
});
