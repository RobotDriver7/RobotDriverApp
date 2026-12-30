export interface GcodeCommand {
  /** 1-based line number in the original file. */
  sourceLine: number;
  /** Original text of that line. */
  raw: string;
  /** Command with comments, checksums, and surrounding space removed. */
  command: string;
}

export interface ParsedGcode {
  commands: GcodeCommand[];
  sourceLineCount: number;
  skippedLineCount: number;
  warnings: string[];
}

const UNSAFE_G28 = /\bG28\b/i;

/** Strip `;` comments, `(...)` comments, checksums, and a leading line number. */
export function stripGcodeLine(line: string): string {
  let text = line.replace(/^\uFEFF/, "");
  const semicolon = text.indexOf(";");
  if (semicolon >= 0) text = text.slice(0, semicolon);
  text = text.replace(/\([^)]*\)/g, "");
  text = text.replace(/\*[0-9A-Fa-f]+$/, "");
  text = text.replace(/^N\d+\s*/i, "");
  return text.trim();
}

export function parseGcode(source: string): ParsedGcode {
  const normalized = source.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = normalized.length === 0 ? [] : normalized.split("\n");
  // A trailing newline produces a final empty split; that is not an extra source line.
  const sourceLineCount =
    lines.length > 0 && lines[lines.length - 1] === "" ? lines.length - 1 : lines.length;

  const commands: GcodeCommand[] = [];
  const warnings: string[] = [];
  let skippedLineCount = 0;
  let sawG28 = false;

  for (let i = 0; i < sourceLineCount; i++) {
    const raw = lines[i] ?? "";
    const command = stripGcodeLine(raw);
    if (!command || command === "%") {
      skippedLineCount += 1;
      continue;
    }
    if (UNSAFE_G28.test(command)) sawG28 = true;
    commands.push({ sourceLine: i + 1, raw, command });
  }

  if (sawG28) {
    warnings.push(
      "This file contains G28. The HUENIT arm has no limit switches, and community reports say G28 can drive the arm into its mechanical stops.",
    );
  }

  return { commands, sourceLineCount, skippedLineCount, warnings };
}

export function fileContainsG28(commands: readonly GcodeCommand[]): boolean {
  return commands.some((item) => UNSAFE_G28.test(item.command));
}

const MOTION = /^(G0|G00|G1|G01|G2|G02|G3|G03|G28|G29|G30)\b/i;

export function isMotionCommand(command: string): boolean {
  return MOTION.test(command.trim());
}

export function isG28Command(command: string): boolean {
  return UNSAFE_G28.test(command);
}

export function isOfficialHomeCommand(command: string): boolean {
  return /^M1008\s+A5\b/i.test(command.trim());
}
