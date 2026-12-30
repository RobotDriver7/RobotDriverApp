import type { GcodeCommand } from "./gcode";
import { isG28Command, isMotionCommand, isOfficialHomeCommand } from "./gcode";
import { CMD_WAIT_MOTION, timeoutForCommand } from "./protocol";
import { CommandError, type CommandResult } from "./session";

export type StreamStatus = "idle" | "running" | "paused" | "stopping" | "done" | "error" | "stopped";

export interface StreamProgress {
  status: StreamStatus;
  sent: number;
  total: number;
  current: GcodeCommand | null;
  message: string;
}

export interface CommandSender {
  command(line: string, timeoutMs: number): Promise<CommandResult>;
  readonly repliesExpected?: boolean;
}

export interface StreamOptions {
  waitForMotion?: boolean;
  allowG28?: boolean;
}

export class GcodeStreamer {
  private status: StreamStatus = "idle";
  private pauseGate: Promise<void> | null = null;
  private releasePause: (() => void) | null = null;
  private stopRequested = false;
  private index = 0;
  private commands: GcodeCommand[] = [];

  constructor(
    private readonly sender: CommandSender,
    private readonly onProgress: (progress: StreamProgress) => void = () => undefined,
  ) {}

  get currentStatus(): StreamStatus {
    return this.status;
  }

  pause(): void {
    if (this.status !== "running") return;
    this.status = "paused";
    this.pauseGate = new Promise((resolve) => {
      this.releasePause = resolve;
    });
    this.emit(this.commands[this.index] ?? null, "Paused. The current command finishes before the stream holds.");
  }

  resume(): void {
    if (this.status !== "paused") return;
    this.status = "running";
    this.releasePause?.();
    this.releasePause = null;
    this.pauseGate = null;
    this.emit(this.commands[this.index] ?? null, "Resumed");
  }

  stop(): void {
    if (this.status !== "running" && this.status !== "paused") return;
    this.stopRequested = true;
    this.status = "stopping";
    this.releasePause?.();
    this.releasePause = null;
    this.pauseGate = null;
    this.emit(this.commands[this.index] ?? null, "Stopping");
  }

  async run(commands: readonly GcodeCommand[], options: StreamOptions = {}): Promise<StreamStatus> {
    if (this.status === "running" || this.status === "paused" || this.status === "stopping") {
      throw new Error("A stream is already running");
    }

    this.commands = [...commands];
    this.index = 0;
    this.stopRequested = false;
    this.status = "running";
    const waitForMotion = options.waitForMotion ?? true;
    this.emit(null, commands.length === 0 ? "Nothing to send" : "Streaming");

    try {
      while (this.index < this.commands.length) {
        if (this.stopRequested) {
          this.status = "stopped";
          this.emit(this.commands[this.index] ?? null, "Stopped");
          return this.status;
        }

        if (this.pauseGate) await this.pauseGate;
        if (this.stopRequested) continue;

        const item = this.commands[this.index];
        if (!item) break;

        if (isG28Command(item.command)) {
          throw new CommandError(
            `Line ${item.sourceLine} is G28, which is blocked because the HUENIT arm has no limit switches.`,
          );
        }
        if (isOfficialHomeCommand(item.command)) {
          throw new CommandError(
            `Line ${item.sourceLine} is M1008 A5, which homes the arm. Use Home instead: raise Z, then G1 X0 Y180.`,
          );
        }

        this.emit(item, `Sending line ${item.sourceLine}`);
        await this.sender.command(item.command, timeoutForCommand(item.command));

        if (waitForMotion && isMotionCommand(item.command) && this.sender.repliesExpected !== false) {
          await this.sender.command(CMD_WAIT_MOTION, timeoutForCommand(CMD_WAIT_MOTION));
        }

        this.index += 1;
        this.emit(item, `Finished line ${item.sourceLine}`);
        // Let the page paint and accept Stop between lines. A mock or a fast
        // ack can otherwise keep the whole job inside one microtask chain.
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
      }

      if (this.stopRequested) {
        this.status = "stopped";
        this.emit(null, "Stopped");
        return this.status;
      }

      this.status = "done";
      this.emit(null, "Finished");
      return this.status;
    } catch (error) {
      if (this.stopRequested) {
        this.status = "stopped";
        this.emit(this.commands[this.index] ?? null, "Stopped");
        return this.status;
      }
      this.status = "error";
      const message = error instanceof Error ? error.message : "Stream failed";
      this.emit(this.commands[this.index] ?? null, message);
      throw error;
    }
  }

  private emit(current: GcodeCommand | null, message: string): void {
    this.onProgress({
      status: this.status,
      sent: this.index,
      total: this.commands.length,
      current,
      message,
    });
  }
}
