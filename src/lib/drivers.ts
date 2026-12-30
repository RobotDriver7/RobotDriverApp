export type DriverVerdict = "supported" | "unsupported" | "unknown";

export interface DriverCheck {
  command: string;
  raw: string;
  verdict: DriverVerdict;
  detail: string;
}

function textOf(lines: readonly string[]): string {
  return lines.map((line) => line.trim()).filter(Boolean).join("\n");
}

function looksUnknown(raw: string): boolean {
  return /unknown command|not supported|invalid command|error:/i.test(raw) && !/stallguard|tmc|driver/i.test(raw);
}

/** M122 is Marlin TMC driver status. HUENIT firmware may answer, ignore it, or treat M122 B as system info. */
export function judgeM122(lines: readonly string[], timedOut = false): DriverCheck {
  const raw = textOf(lines);
  if (timedOut || !raw) {
    return { command: "M122", raw: raw || "(no reply)", verdict: "unsupported", detail: "No TMC driver status came back. StallGuard reads are not exposed." };
  }
  if (looksUnknown(raw)) {
    return { command: "M122", raw, verdict: "unsupported", detail: "Firmware rejected M122. TMC driver status is not exposed." };
  }
  if (/stallguard|sg_result|tmc2209|driver registers|testing x|otpw|ola|s2ga/i.test(raw)) {
    return { command: "M122", raw, verdict: "supported", detail: "M122 returned TMC driver status. StallGuard fields can be used as a contact hint." };
  }
  return {
    command: "M122",
    raw,
    verdict: "unknown",
    detail: "M122 answered, but the reply is not a TMC driver report. Do not treat StallGuard as available.",
  };
}

/** M914 reads or sets the StallGuard threshold on Marlin TMC drivers. */
export function judgeM914(lines: readonly string[], timedOut = false): DriverCheck {
  const raw = textOf(lines);
  if (timedOut || !raw) {
    return { command: "M914", raw: raw || "(no reply)", verdict: "unsupported", detail: "No StallGuard threshold came back." };
  }
  if (looksUnknown(raw)) {
    return { command: "M914", raw, verdict: "unsupported", detail: "Firmware rejected M914. StallGuard thresholds are not exposed." };
  }
  if (/stallguard|homing sensitivity|m914/i.test(raw) || /\b[XYZ]\d+\b/.test(raw)) {
    return { command: "M914", raw, verdict: "supported", detail: "M914 returned StallGuard thresholds." };
  }
  return { command: "M914", raw, verdict: "unknown", detail: "M914 answered without a StallGuard threshold." };
}

export function stallIndicated(lines: readonly string[]): boolean {
  return /stall|sg_result\s*[:=]?\s*0\b|driver error/i.test(textOf(lines));
}
