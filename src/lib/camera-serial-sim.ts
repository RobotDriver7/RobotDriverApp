import type { BytePort } from "./bytes";
import { CAMERA_BRIDGE_VERSION, cameraImageLines } from "./camera-bridge";
import { MockCameraPort } from "./mock-camera";
import { mockCameraJpeg } from "./mock-jpeg";

/** Real byte sequences from the owner logs. */
export const OWNER_CAMERA_BYTES = {
  stockHome: "init i2c:2 freq:100000 [CANMV]: find ov2640 [CANMV]: find ov sensor None viewPage - switch_view 2 <Div object at 8021e100>\n",
  stockHomeShort: "None viewPage - switch_view 2 <Div object at 8021e100>\n",
  wrongBaud: `${".".repeat(80)}\n`,
  loading: "HUENIT loading 10%\n",
  zeroByte: "",
  replBanner: "MicroPython v2.0.36 on 2025-06-26; Huenit_Board with kendryte-k210\r\nType \"help()\" for more information.\r\n>>> ",
  interruptReboot: "KeyboardInterrupt:\r\nMicroPython v2.0.36 on 2025-06-26; Huenit_Board with kendryte-k210\r\n>>> \r\n[CanMV]: soft reboot\r\n[HUENIT] init end\r\ninit i2c:2 freq:100000\r\n[CANMV]: find ov2640\r\n",
  memoryError: "MemoryError: memory allocation failed, allocating 76800 bytes\r\n",
  scriptReady: `RDCAM READY v${CAMERA_BRIDGE_VERSION}\n`,
  scriptError: "Camera error\nstage bridge loop\n",
  closed: "USB arm is closed.",
} as const;

export type CameraSimScenario =
  | "loading"
  | "stock-home"
  | "stock-repl"
  | "script-current"
  | "script-outdated"
  | "script-error"
  | "camera-on-arm"
  | "no-camera"
  | "closed-once"
  | "memory-error"
  | "zero-byte";

/** Serial stand-in that answers with the owner's real camera bytes. */
export class CameraSerialSim implements BytePort {
  readonly paceMs = 0;
  readonly armWrites: string[] = [];
  readonly cameraWrites: string[] = [];
  mode: CameraSimScenario;
  scriptVersion: number;
  pendingFlag = false;
  private onChunk: ((chunk: Uint8Array) => void) | null = null;
  private closed = false;
  private repl: MockCameraPort;
  private line = "";
  private closedOnce: boolean;
  private raw = false;
  stale = false;
  pendingLaunch = false;
  launcherBroken = false;
  stockLocked = false;
  private launchBuf = "";

  constructor(scenario: CameraSimScenario, scriptVersion = CAMERA_BRIDGE_VERSION) {
    this.mode = scenario;
    this.scriptVersion = scriptVersion;
    this.closedOnce = scenario === "closed-once";
    this.repl = new MockCameraPort("# stock boot\n", true, "/flash");
    this.repl.files.set("/flash/boot.py", "repl = 1\n# stock boot\n");
    this.repl.files.delete("/flash/main.py");
    this.repl.files.set("/flash/led.py", "# CanMV led.py\n# modules.ws2812(8, 50)\ndef init():\n    pass\ndef setColor(i, r, g, b):\n    pass\ndef set_color(i, r, g, b):\n    pass\ndef show():\n    pass\n");
  }

  get files(): Map<string, string> {
    return this.repl.files;
  }

  pressStandby(): void {
    this.mode = "loading";
    this.emit(OWNER_CAMERA_BYTES.loading);
  }

  finishLoadingToHome(): void {
    this.mode = "stock-home";
    this.emit(OWNER_CAMERA_BYTES.stockHome);
  }

  holdButton(): void {
    this.mode = "script-current";
    this.scriptVersion = CAMERA_BRIDGE_VERSION;
    this.emit(OWNER_CAMERA_BYTES.scriptReady);
  }

  async start(onChunk: (chunk: Uint8Array) => void): Promise<void> {
    this.closed = false;
    this.stale = false;
    this.onChunk = onChunk;
    if (this.pendingLaunch && this.mode === "stock-home") {
      this.mode = "script-current";
      this.scriptVersion = CAMERA_BRIDGE_VERSION;
    }
    if (this.mode === "camera-on-arm") {
      this.armWrites.push("open");
      return;
    }
    if (this.mode === "no-camera" || this.mode === "zero-byte") return;
    if (this.mode === "loading") this.emit(OWNER_CAMERA_BYTES.loading);
    else if (this.mode === "stock-home" || this.mode === "closed-once") this.emit(OWNER_CAMERA_BYTES.stockHome);
    else if (this.mode === "stock-repl") this.emit(OWNER_CAMERA_BYTES.replBanner);
    else if (this.mode === "memory-error") this.emit(OWNER_CAMERA_BYTES.memoryError + OWNER_CAMERA_BYTES.stockHome);
    else if (this.mode === "script-current" || this.mode === "script-outdated" || this.mode === "script-error") {
      this.emit(this.mode === "script-error" ? OWNER_CAMERA_BYTES.scriptError : "");
      this.emit(`RDCAM READY v${this.scriptVersion}\n`);
    }
    if (this.inRepl()) await this.repl.start(onChunk);
  }

  async write(data: Uint8Array): Promise<void> {
    if (this.mode === "camera-on-arm") {
      this.armWrites.push(new TextDecoder().decode(data));
      throw new Error("Camera setup wrote to the arm port.");
    }
    if (this.closed || this.stale) throw new Error("USB serial is closed.");
    if (this.closedOnce) {
      this.closedOnce = false;
      throw new Error(OWNER_CAMERA_BYTES.closed);
    }
    const text = new TextDecoder().decode(data);
    this.cameraWrites.push(text);
    if (this.mode === "no-camera" || this.mode === "zero-byte") return;
    if (text.includes("\x01")) this.raw = true;
    if (text.includes("\x02") || text.includes("\x03")) this.raw = false;
    if ((text === "\x04" && this.inRepl() && !this.raw) || text.includes("machine.reset")) {
      this.stale = true;
      this.pendingLaunch = false;
      this.stockLocked = false;
      // CanMV runs /flash/boot.py on a normal boot.
      const boot = this.files.get("/flash/boot.py") || "";
      const main = this.files.get("/flash/main.py") || "";
      if (boot.includes("RobotDriver camera boot") && boot.includes("main.py") && main.trim()) {
        this.mode = "script-current";
        this.scriptVersion = CAMERA_BRIDGE_VERSION;
      } else {
        this.mode = "stock-repl";
      }
      return;
    }
    if (this.mode === "stock-home" && this.stockLocked && (text.includes("\x03") || text.includes("\x01"))) {
      // After a reset that left stock running, the UI loop ignores Ctrl-C.
      this.emit(OWNER_CAMERA_BYTES.stockHome);
      return;
    }
    if (this.inRepl() || text.includes("\x01") || text.includes("\x03") || text.includes("\x05")) {
      if (!this.inRepl() && (text.includes("\x03") || text.includes("CAMREPL"))) {
        this.mode = "stock-repl";
        this.emit(OWNER_CAMERA_BYTES.interruptReboot);
        if (this.onChunk) await this.repl.start(this.onChunk);
      }
      if (text.includes("\x03") || text.includes("\x01") || this.inRepl()) {
        this.mode = "stock-repl";
        if (this.onChunk && !this.repl.isOpen()) await this.repl.start(this.onChunk);
        await this.repl.write(data);
        if (text.includes("\x03") || text.includes("\x02")) this.launchBuf = "";
        else this.launchBuf += text;
        if (this.launchBuf.includes("/flash/main.py") && this.launchBuf.includes("exec(")) {
          this.launchBuf = "";
          this.mode = "script-current";
          this.scriptVersion = CAMERA_BRIDGE_VERSION;
          this.emit(`RDCAM READY v${this.scriptVersion}\n`);
        }
        return;
      }
    }
    for (const char of text) this.feed(char);
  }

  async close(): Promise<void> {
    this.closed = true;
    this.onChunk = null;
    await this.repl.close();
  }

  async setBaud(_baud: number): Promise<void> {
    // The simulator answers the baud the scenario uses.
  }

  private inRepl(): boolean {
    return this.mode === "stock-repl";
  }

  private feed(char: string): void {
    if (char !== "\n" && char !== "\r") {
      this.line += char;
      if (this.mode === "stock-home" || this.mode === "loading" || this.mode === "memory-error") this.emit(char);
      return;
    }
    const line = this.line.trim();
    this.line = "";
    if (!line) return;
    if (this.mode === "stock-home" || this.mode === "stock-repl" || this.mode === "loading" || this.mode === "memory-error") {
      this.emit(`${line}\n`);
      if (this.mode !== "stock-repl") this.emit(">>> ");
      return;
    }
    if (line.startsWith("CAMPING")) {
      this.emit(`CAMPONG 1 v${this.scriptVersion}\n`);
      return;
    }
    if (line.startsWith("CAMREPL") || line.startsWith("CAMEXIT")) {
      this.mode = "stock-repl";
      this.emit("CAMACK repl\n>>> ");
      return;
    }
    if (line.startsWith("CAMCOUNT")) {
      this.emit("CAMACK count\n");
      return;
    }
    if (line.startsWith("CAMSNAP")) {
      for (const reply of cameraImageLines(mockCameraJpeg())) this.emit(`${reply}\n`);
    }
  }

  private emit(text: string): void {
    this.onChunk?.(new TextEncoder().encode(text));
  }
}
