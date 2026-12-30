import { isBleDisconnectError } from "./bluetooth";
import { decodeAscii, encodeAscii, type BytePort } from "./bytes";
import { isG28Command } from "./gcode";
import { JpegAssembler } from "./jpeg";
import { isAckLine, isBusyLine, isErrorLine, parsePose, type Pose } from "./protocol";

export type SessionLogKind = "tx" | "rx" | "info" | "error";

export interface SessionLog {
  kind: SessionLogKind;
  text: string;
}

export interface CommandResult {
  ok: boolean;
  lines: string[];
  pose: Pose | null;
  error?: string;
}

export class CommandError extends Error {
  readonly lines: string[];
  constructor(message: string, lines: string[] = []) {
    super(message);
    this.name = "CommandError";
    this.lines = lines;
  }
}

interface Pending {
  lines: string[];
  pose: Pose | null;
  resolve: (result: CommandResult) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
  timeoutMs: number;
}

export class GcodeSession {
  private port: BytePort | null = null;
  private buffer = "";
  private pending: Pending | null = null;
  private chain: Promise<unknown> = Promise.resolve();
  private closed = true;
  private jpegWait: {
    assembler: JpegAssembler;
    resolve: (frame: Uint8Array | null) => void;
    timer: ReturnType<typeof setTimeout>;
  } | null = null;
  private readonly lineListeners = new Set<(line: string) => void>();
  private readonly onLog: (entry: SessionLog) => void;
  private readonly onPose: (pose: Pose) => void;
  private readonly onClosed: (reason?: string) => void;

  constructor(handlers: {
    onLog?: (entry: SessionLog) => void;
    onPose?: (pose: Pose) => void;
    onClosed?: (reason?: string) => void;
  } = {}) {
    this.onLog = handlers.onLog ?? (() => undefined);
    this.onPose = handlers.onPose ?? (() => undefined);
    this.onClosed = handlers.onClosed ?? (() => undefined);
  }

  get isOpen(): boolean {
    return this.port !== null && !this.closed;
  }

  async attach(port: BytePort): Promise<void> {
    if (this.port) await this.detach();
    this.port = port;
    this.closed = false;
    this.buffer = "";
    await port.start(
      (chunk) => this.ingestBytes(chunk),
      (reason) => this.handleClose(reason),
    );
    try {
      await port.setSignals?.({ dataTerminalReady: true, requestToSend: false });
    } catch {
      // Some ports reject signal changes. The link can still work.
    }
  }

  async detach(): Promise<void> {
    const port = this.port;
    this.port = null;
    this.rejectPending(new CommandError("Disconnected"));
    this.finishJpeg(null);
    this.closed = true;
    if (port) {
      try {
        await port.close();
      } catch {
        // Port may already be gone.
      }
    }
  }

  /** Queue a command and wait until the arm answers with ok, an error, or a timeout. */
  command(line: string, timeoutMs: number): Promise<CommandResult> {
    const run = this.chain.then(() => this.sendAndWait(line, timeoutMs));
    this.chain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  /** Stop waiting for the current acknowledgment. The caller may then send a halt command. */
  abortWait(reason = "Stopped"): void {
    this.rejectPending(new CommandError(reason));
    this.finishJpeg(null);
  }

  /** Camera bridge lines can arrive after the arm has already answered ok. */
  onLine(listener: (line: string) => void): () => void {
    this.lineListeners.add(listener);
    return () => this.lineListeners.delete(listener);
  }

  /**
   * Listen on the already-open arm link for a JPEG frame.
   * No published HUENIT command returns camera images on this port; this only
   * succeeds if the firmware happens to emit JPEG bytes.
   */
  captureJpeg(timeoutMs: number): Promise<Uint8Array | null> {
    if (!this.isOpen) return Promise.resolve(null);
    this.finishJpeg(null);
    return new Promise((resolve) => {
      this.jpegWait = {
        assembler: new JpegAssembler(),
        resolve,
        timer: setTimeout(() => this.finishJpeg(null), timeoutMs),
      };
    });
  }

  private async sendAndWait(line: string, timeoutMs: number): Promise<CommandResult> {
    const port = this.port;
    if (!port || this.closed) throw new CommandError("Not connected");
    const command = line.trim();
    if (!command) throw new CommandError("Empty command");
    if (isG28Command(command)) {
      throw new CommandError("G28 is blocked. The HUENIT arm has no limit switches.");
    }

    this.onLog({ kind: "tx", text: command });

    // Arm the waiter before writing. A fast device, including the mock arm, can
    // answer before the write promise settles.
    const reply = new Promise<CommandResult>((resolve, reject) => {
      const pending: Pending = {
        lines: [],
        pose: null,
        resolve,
        reject,
        timeoutMs,
        timer: setTimeout(() => {
          if (this.pending !== pending) return;
          this.pending = null;
          const error = new CommandError(`Timed out waiting for ok after ${command}`, pending.lines);
          this.onLog({ kind: "error", text: error.message });
          reject(error);
        }, timeoutMs),
      };
      this.pending = pending;
    });

    try {
      await port.write(encodeAscii(`${command}\n`));
    } catch (error) {
      const failure = error instanceof Error ? error : new CommandError("Serial write failed");
      this.rejectPending(failure);
      if (isBleDisconnectError(failure)) this.handleClose(failure.message);
    }
    return await reply;
  }

  private finishJpeg(frame: Uint8Array | null): void {
    const wait = this.jpegWait;
    if (!wait) return;
    clearTimeout(wait.timer);
    this.jpegWait = null;
    wait.resolve(frame);
  }

  private ingestBytes(chunk: Uint8Array): void {
    if (this.jpegWait) {
      const frames = this.jpegWait.assembler.push(chunk);
      if (frames[0]) this.finishJpeg(frames[0]);
    }
    this.ingest(decodeAscii(chunk));
  }

  private ingest(text: string): void {
    this.buffer += text;
    while (true) {
      const newline = this.buffer.search(/[\r\n]/);
      if (newline < 0) break;
      const line = this.buffer.slice(0, newline);
      const skip = this.buffer[newline] === "\r" && this.buffer[newline + 1] === "\n" ? 2 : 1;
      this.buffer = this.buffer.slice(newline + skip);
      if (line.trim()) this.handleLine(line);
    }
  }

  private handleLine(line: string): void {
    const text = line.trim();
    this.onLog({ kind: "rx", text });
    for (const listener of this.lineListeners) listener(text);
    const pose = parsePose(text);
    if (pose) {
      if (this.pending) this.pending.pose = pose;
      this.onPose(pose);
    }

    const pending = this.pending;
    if (!pending) return;
    pending.lines.push(text);

    if (isBusyLine(text) && !isAckLine(text)) {
      clearTimeout(pending.timer);
      pending.timer = setTimeout(() => {
        if (this.pending !== pending) return;
        this.pending = null;
        const error = new CommandError("Timed out while the arm reported busy", pending.lines);
        this.onLog({ kind: "error", text: error.message });
        pending.reject(error);
      }, pending.timeoutMs);
      return;
    }

    if (isErrorLine(text)) {
      this.finishPending({
        ok: false,
        lines: pending.lines,
        pose: pending.pose,
        error: text,
      });
      return;
    }

    if (isAckLine(text)) {
      this.finishPending({
        ok: true,
        lines: pending.lines,
        pose: pending.pose,
      });
    }
  }

  private finishPending(result: CommandResult): void {
    const pending = this.pending;
    if (!pending) return;
    clearTimeout(pending.timer);
    this.pending = null;
    if (result.ok) pending.resolve(result);
    else pending.reject(new CommandError(result.error ?? "Command failed", result.lines));
  }

  private rejectPending(error: Error): void {
    const pending = this.pending;
    if (!pending) return;
    clearTimeout(pending.timer);
    this.pending = null;
    pending.reject(error);
  }

  private handleClose(reason?: string): void {
    if (this.closed) return;
    this.closed = true;
    this.port = null;
    this.rejectPending(new CommandError(reason || "Serial port closed"));
    this.finishJpeg(null);
    this.onClosed(reason);
  }
}
