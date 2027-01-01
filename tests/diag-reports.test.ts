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
    appVersion: "v-camera-fix-26",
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
    expect(compactDiagSummary(reports[6]!)).toContain("App v-camera-fix-26");
    expect(formatDiagReport(reports[6]!)).toContain("detail 8");
  });

  it("puts Copy at the top right of the report window", () => {
    const head = html.slice(html.indexOf("diag-report-head"), html.indexOf("diag-report-list"));
    expect(head.indexOf("Diagnostics")).toBeLessThan(head.indexOf('id="diag-report-copy"'));
    expect(html).toContain('id="diag-report-copy"');
    expect(html).toContain("Full detail");
  });

  it("stores reports in the public Documents folder that survives uninstall", () => {
    expect(DIAG_REPORT_FOLDER).toBe("Documents/RobotDriver/diagnostics");
    expect(plugin).toContain("Documents/RobotDriver/diagnostics/");
    expect(plugin).toContain("saveDiagReport");
    expect(plugin).toContain("RELATIVE_PATH");
  });
});
