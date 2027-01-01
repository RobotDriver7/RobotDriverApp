/** Public folder that survives closing or uninstalling the app. */
export const DIAG_REPORT_FOLDER = "Documents/RobotDriver/diagnostics";
export const DIAG_REPORT_LIMIT = 7;
export const DIAG_REPORT_STORE = "robotdriver-diag-reports";

export interface DiagReport {
  id: string;
  time: string;
  appVersion: string;
  cameraVersion: string;
  result: string;
  failingStep: string;
  keyBytes: string;
  detail: string;
}

export function compactDiagSummary(report: DiagReport): string {
  return [
    report.time,
    `App ${report.appVersion}`,
    `Camera ${report.cameraVersion || "unknown"}`,
    report.result,
    report.failingStep ? `Step ${report.failingStep}` : "Step none",
    report.keyBytes || "no bytes",
  ].join(" · ");
}

export function formatDiagReport(report: DiagReport): string {
  return `${compactDiagSummary(report)}\n\n${report.detail}`.trim();
}

/** Keep the newest reports. The oldest is dropped once there are more than 7. */
export function rotateDiagReports(reports: readonly DiagReport[], next: DiagReport, limit = DIAG_REPORT_LIMIT): DiagReport[] {
  return [...reports.filter((report) => report.id !== next.id), next].slice(-limit);
}

export function diagReportFileName(report: DiagReport): string {
  return `${report.id}.txt`;
}

export function loadDiagReports(store: Pick<Storage, "getItem"> = localStorage): DiagReport[] {
  try {
    const parsed = JSON.parse(store.getItem(DIAG_REPORT_STORE) || "[]") as DiagReport[];
    return Array.isArray(parsed) ? parsed.slice(-DIAG_REPORT_LIMIT) : [];
  } catch {
    return [];
  }
}

export function saveDiagReports(reports: readonly DiagReport[], store: Pick<Storage, "setItem"> = localStorage): void {
  store.setItem(DIAG_REPORT_STORE, JSON.stringify(reports.slice(-DIAG_REPORT_LIMIT)));
}
