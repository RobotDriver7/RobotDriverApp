/** Advanced tools stay off until Help turns them on. */
export const ADVANCED_KEY = "huenit-advanced";

export function readAdvanced(store: Pick<Storage, "getItem"> = localStorage): boolean {
  try {
    return store.getItem(ADVANCED_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeAdvanced(on: boolean, store: Pick<Storage, "setItem"> = localStorage): void {
  store.setItem(ADVANCED_KEY, on ? "1" : "0");
}

export function applyAdvanced(on: boolean, root: HTMLElement = document.documentElement): void {
  root.dataset.advanced = on ? "on" : "off";
}

export function advancedIsOn(root: HTMLElement = document.documentElement): boolean {
  return root.dataset.advanced === "on";
}

/** Plain status for the default screens. The setup log still keeps the technical line. */
export function friendlyUserStatus(text: string, advanced = false): string {
  const line = text.replace(/\s+/g, " ").trim();
  if (advanced || !line) return line;
  if (/Command:|Install update failed|did not answer "raw REPL"/i.test(line)) return line;
  if (/ENOENT|Traceback|boot\.py|\/flash|\/sd\b|baud|REPL|VID|PID|0x[0-9a-f]+/i.test(line) && /fail|error|stopped|could not|did not/i.test(line)) {
    return "That step did not finish. Try again, or share the report.";
  }
  if (/Connecting|Interrupting|Talk to the camera|raw REPL|Opening|USB open|Checking the camera/i.test(line)) return "Connecting to camera…";
  if (/Writing|Installing camera|Install update|camera update|Installing camera update/i.test(line)) return "Updating camera…";
  if (/Camera update installed|Installed, launch sent|Camera files stayed|Camera is ready|Camera updated|Camera files read back/i.test(line)) return "Camera updated";
  if (/Backup|backed up|Original stock/i.test(line)) return "Saving a camera backup…";
  if (/Resetting the camera|Starting the script|launch sent|Starting the camera/i.test(line)) return "Starting the camera…";
  if (/Camera bridge running/i.test(line)) return "Camera ready";
  if (/Camera bridge not running/i.test(line)) return "Camera needs a start";
  if (/Camera reply: checking/i.test(line)) return "Checking the camera…";
  if (/Camera reply: none/i.test(line)) return "Camera has not answered yet";
  if (/Camera reply:/i.test(line)) return "Camera is answering";
  if (/Last heard/i.test(line)) return "";
  if (line.length <= 72) return line;
  return `${line.slice(0, 69).trim()}…`;
}

export function friendlyDiagLine(summary: string, advanced = false): string {
  if (advanced) return summary;
  if (/fail/i.test(summary)) return "Setup did not finish";
  if (/ready|updated|done/i.test(summary)) return "Camera updated";
  return "Setup run";
}

export function fullTechnicalReport(parts: { setup?: string; bluetooth?: string; camera?: string; diag?: string }): string {
  return [
    parts.setup?.trim() || "No setup details.",
    parts.diag?.trim() || "",
    parts.bluetooth?.trim() || "No Bluetooth events yet.",
    parts.camera?.trim() || "",
  ].filter(Boolean).join("\n\n");
}
