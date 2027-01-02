import type { BytePort } from "./bytes";
import { decodeAscii } from "./bytes";
import { encodeCamFound, simplifyPolygon, type CamFindResult } from "./camfind";
import { matchShape, SHAPE_MATCH_MIN } from "./shape-match";
import { encodeCamShape, type CamShapeResult } from "./shape-link";
import type { ShapeTemplate } from "./shape-template";
import { CAMERA_BRIDGE_VERSION, cameraImageLines, cameraPayload } from "./camera-bridge";
import {
  assembleCameraJob,
  cameraJobGcode,
  fitCameraJob,
  type CameraJobDesign,
  type CameraJobParams,
} from "./camera-job";
import { defaultSampleMatPose, matMmToArm } from "./mat-pose";
import { detectMat, detectWorkpieceOnMat } from "./mat";
import { mockCameraJpeg } from "./mock-jpeg";
import { mockCoinLines } from "./coin-sort";
import { renderPhotoMat } from "./mat-synth";

export class MockArmPort implements BytePort {
  constructor(
    private readonly camera: "bridge" | "missing" | "silent" | "stock" = "bridge",
    readonly replies = true,
  ) {
    this.scriptUp = camera === "bridge";
  }

  private onChunk: ((chunk: Uint8Array) => void) | null = null;
  private onClose: ((reason?: string) => void) | null = null;
  private closed = false;
  private x = 0.18;
  private y = 180.03;
  private z = -0.08;
  private absolute = true;
  private beat: ReturnType<typeof setInterval> | null = null;
  private beats = 0;
  readonly log: string[] = [];
  private camReg: { ox: number; oy: number; ang: number; scale: number } | null = null;
  private jobChunks: string[] = [];
  private jobParams: CameraJobParams | null = null;
  private jobDesign: CameraJobDesign | null = null;
  private jobStop = false;
  private shapePoints: { x: number; y: number }[] = [];
  private classLabels: string[] = [];
  cameraMoves: string[] = [];
  private scriptUp = true;

  async start(onChunk: (chunk: Uint8Array) => void, onClose: (reason?: string) => void): Promise<void> {
    this.onChunk = onChunk;
    this.onClose = onClose;
    this.closed = false;
    if (this.camera === "bridge") {
      this.emit(`CAMREADY v${CAMERA_BRIDGE_VERSION}\n`);
      this.beat = setInterval(() => {
        this.beats += 1;
        this.emit(`CAMALIVE ${this.beats}\n`);
      }, 3000);
    }
  }

  private emit(text: string): void {
    if (this.closed) return;
    this.onChunk?.(new TextEncoder().encode(text));
  }

  async setSignals(): Promise<void> {}

  async write(data: Uint8Array): Promise<void> {
    if (this.closed) throw new Error("Mock arm is closed");
    const text = decodeAscii(data);
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line) continue;
      this.log.push(line);
      if (!this.replies) continue;
      const reply = this.respond(line);
      const bytes = new TextEncoder().encode(reply);
      queueMicrotask(() => {
        if (!this.closed) this.onChunk?.(bytes);
      });
    }
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    if (this.beat) clearInterval(this.beat);
    this.beat = null;
    this.onClose?.("Mock arm closed");
  }

  private respond(line: string): string {
    const upper = line.toUpperCase();
    if (upper.startsWith("G90")) this.absolute = true;
    if (upper.startsWith("G91")) this.absolute = false;
    if (upper.startsWith("G0") || upper.startsWith("G1")) {
      const x = axis(line, "X");
      const y = axis(line, "Y");
      const z = axis(line, "Z");
      if (x !== null) this.x = this.absolute ? x : this.x + x;
      if (y !== null) this.y = this.absolute ? y : this.y + y;
      if (z !== null) this.z = this.absolute ? z : this.z + z;
    }
    if (/^M1008\s+A5\b/.test(upper)) {
      this.x = 0;
      this.y = 180;
      this.z = 0;
      return "ok\n";
    }
    if (upper.startsWith("M1008")) {
      return `COORD- X:${this.x.toFixed(2)} Y:${this.y.toFixed(2)} Z:${this.z.toFixed(2)}\nok\n`;
    }
    if (upper.startsWith("M122")) {
      return "M122 mock: TMC driver status is not a live FYSETC report\nok\n";
    }
    if (upper.startsWith("M914")) {
      return "Unknown command: M914\nok\n";
    }
    if (upper.startsWith("M906")) {
      return "XYZE driver current: 600\nok\n";
    }
    if (upper.startsWith("M114")) {
      return `X:${this.x.toFixed(2)} Y:${this.y.toFixed(2)} Z:${this.z.toFixed(2)}\n@ current_module: LASER\nok\n`;
    }
    if (upper.startsWith("M115")) return "FIRMWARE_NAME:Marlin HUENIT mock\nok\n";
    if (upper.startsWith("M4100") || upper.startsWith("M410")) return "ok\n";
    if (upper.includes("G28")) return "error: G28 blocked in mock\n";
    if (upper.startsWith("M118")) {
      if (this.camera === "silent") return "";
      const payload = cameraPayload(line);
      if (/^CAMSTART\b/i.test(payload)) {
        this.scriptUp = true;
        return `CAMREADY v${CAMERA_BRIDGE_VERSION}\nok\n`;
      }
      if (this.camera === "stock" && !this.scriptUp) return "ok\n";
      if (/^CAMPING\b/i.test(payload)) {
        if (this.camera === "missing" && !this.scriptUp) return "ok\n";
        if (!this.scriptUp) return "ok\n";
        const token = payload.split(/\s+/)[1] ?? "1";
        return `CAMPONG ${token} v${CAMERA_BRIDGE_VERSION}\nok\n`;
      }
      if (/^CAMTPL\b/i.test(payload)) {
        if (!this.scriptUp) return "ok\n";
        const parts = payload.split(/\s+/);
        if (parts[1] === "B") this.shapePoints = [];
        if (parts[1] === "P" && parts.length >= 5) this.shapePoints.push({ x: Number(parts[3]), y: Number(parts[4]) });
        return "CAMACK tpl\nok\n";
      }
      if (/^CAMCOLOR\b/i.test(payload)) {
        if (!this.scriptUp) return "ok\n";
        const prefer = (payload.split(/\s+/)[1] || "red").toLowerCase();
        const name = ["red", "orange", "yellow", "green", "blue"].includes(prefer) ? prefer : "red";
        return `ok\nCAMCO ${name} 84 48 36 70 54\n`;
      }
      if (/^CAMCOIN\b/i.test(payload)) {
        if (!this.scriptUp) return "ok\n";
        const parts = payload.split(/\s+/);
        if ((parts[1] || "").toUpperCase() === "TEACH") return `ok\nCAMACK coin ${parts[2] || "coin"}\n`;
        const currency = (parts[1] || "USD").toUpperCase();
        const allowed = ["USD", "EUR", "GBP", "CAD", "AUD", "JPY", "CHF"];
        const code = allowed.includes(currency) ? currency : "USD";
        return `ok\n${mockCoinLines(code as "USD" | "EUR" | "GBP" | "CAD" | "AUD" | "JPY" | "CHF").join("\n")}\n`;
      }
      if (/^CAMFACE\b/i.test(payload)) {
        if (!this.scriptUp) return "ok\n";
        return "ok\nCAMFA face 78 96 70 64 80\n";
      }
      if (/^CAMCLASS\b/i.test(payload)) {
        if (!this.scriptUp) return "ok\n";
        const parts = payload.split(/\s+/);
        const op = (parts[1] || "RUN").toUpperCase();
        if (op === "CLEAR") {
          this.classLabels = [];
          return "ok\nCAMACK class\n";
        }
        if (op === "ADD") {
          const label = parts[2] || "object";
          this.classLabels.push(label);
          const count = this.classLabels.filter((item) => item === label).length;
          return `ok\nCAMACK class ${label} ${count}\n`;
        }
        const label = this.classLabels[this.classLabels.length - 1] || "object";
        return `ok\nCAMCI ${label} 81\n`;
      }
      if (/^CAMSHAPE\b/i.test(payload)) {
        if (!this.scriptUp) return "ok\n";
        const shaped = mockCamShapeLine(this.shapePoints);
        return shaped ? `ok\n${shaped}\n` : "ok\nCAMERR shape_failed\n";
      }
      if (/^CAMFIND\b/i.test(payload)) {
        if (!this.scriptUp) return "ok\n";
        const found = mockCamFindLine();
        return found ? `ok\n${found}\n` : "ok\nCAMERR find_failed\n";
      }
      if (/^CAMCAL\b/i.test(payload)) {
        if (!this.scriptUp) return "ok\n";
        return "CAMACK cal\nok\n";
      }
      if (/^CAMREG\b/i.test(payload)) {
        if (!this.scriptUp) return "ok\n";
        const parts = payload.split(/\s+/);
        this.camReg = {
          ox: Number(parts[1]),
          oy: Number(parts[2]),
          ang: Number(parts[3]),
          scale: Number(parts[4]),
        };
        return "CAMACK reg\nok\n";
      }
      if (/^CAMJOB\b/i.test(payload)) {
        if (!this.scriptUp) return "ok\n";
        return this.handleCameraJob(payload);
      }
      if (/^CAMSNAP\b/i.test(payload)) {
        if (!this.scriptUp) return "ok\n";
        return `ok\n${cameraImageLines(mockCameraJpeg()).join("\n")}\n`;
      }
      return "ok\n";
    }
    if (upper.startsWith("BAD")) return "Unknown command\n";
    return "ok\n";
  }

  private handleCameraJob(payload: string): string {
    const parts = payload.split(/\s+/);
    const op = (parts[1] ?? "").toUpperCase();
    if (op === "BEGIN") {
      this.jobChunks = [];
      this.jobDesign = null;
      this.jobStop = false;
      return "CAMACK job\nok\n";
    }
    if (op === "P") {
      this.jobParams = {
        powerS: Number((parts[2] ?? "S0").slice(1)),
        feed: Number((parts[3] ?? "F1800").slice(1)),
        z: Number((parts[4] ?? "Z0").slice(1)),
        marginMm: Number((parts[5] ?? "M3").slice(1)),
        pointerS: Number((parts[6] ?? "D5").slice(1)),
      };
      return "ok\n";
    }
    if (op === "D" && parts[2]) {
      this.jobChunks.push(parts[2]);
      return "ok\n";
    }
    if (op === "END") {
      this.jobDesign = assembleCameraJob(this.jobChunks, Number(parts[2]));
      return this.jobDesign ? "ok\n" : "CAMERR job_crc\nok\n";
    }
    if (op === "STOP") {
      this.jobStop = true;
      return "CAMJOB STOPPED\nok\n";
    }
    if (op === "RUN") {
      if (this.jobStop || !this.jobDesign || !this.jobParams) return "CAMERR job_incomplete\nok\n";
      const pose = defaultSampleMatPose().pose;
      const reg = this.camReg ?? { ox: pose.origin.x, oy: pose.origin.y, ang: pose.angleDeg, scale: pose.scale };
      const found = mockCamFindResult();
      if (!found) return "CAMERR find_failed\nok\n";
      const centerMat = { x: 2.4 * 25.4 + 1.5 * 25.4, y: 1.7 * 25.4 + 1.5 * 25.4 };
      const center = matMmToArm(
        { origin: { x: reg.ox, y: reg.oy }, angleDeg: reg.ang, scale: reg.scale, points: [] },
        centerMat,
      );
      const fitted = fitCameraJob(
        this.jobDesign,
        { center, widthMm: 3 * 25.4, heightMm: 3 * 25.4, angleDeg: 12 + reg.ang },
        this.jobParams.marginMm,
      );
      if (!fitted) return "CAMERR no_fit\nok\n";
      const gcode = cameraJobGcode(fitted, this.jobParams);
      this.cameraMoves = gcode;
      for (const command of gcode) {
        if (this.jobStop) break;
        this.respond(command);
      }
      return this.jobStop ? "CAMJOB STOPPED\nok\n" : "CAMJOB DONE\nok\n";
    }
    return "ok\n";
  }
}

export function mockCamFindResult(): CamFindResult | null {
  const image = renderPhotoMat();
  const mat = detectMat(image);
  if (!mat) return null;
  const piece = detectWorkpieceOnMat(image, mat);
  if (!piece) return null;
  return {
    version: CAMERA_BRIDGE_VERSION,
    cornersPx: mat.cornersPx,
    kind: piece.shape.kind,
    centerPx: piece.shape.centroid,
    angleDeg: piece.angleDeg,
    widthPx: piece.shape.width,
    heightPx: piece.shape.height,
    polygonPx: simplifyPolygon(piece.outlinePx, 16),
    confidence: Math.min(mat.confidence, piece.confidence),
    orientationCertain: mat.orientationCertain,
  };
}

export function mockCamFindLine(): string | null {
  const result = mockCamFindResult();
  return result ? encodeCamFound(result) : null;
}

export function mockCamShapeResult(templatePoints: readonly { x: number; y: number }[] = []): CamShapeResult | null {
  const found = mockCamFindResult();
  if (!found) return null;
  const template: ShapeTemplate = {
    kind: found.kind,
    points: templatePoints.map((point) => ({ x: point.x, y: point.y })),
    widthMm: 40,
    heightMm: 40,
  };
  const matched = templatePoints.length >= 3 ? matchShape(template, found.polygonPx) : { score: 0, angleDeg: found.angleDeg, scale: 1 };
  const design = matched.score >= SHAPE_MATCH_MIN;
  return {
    confidence: design ? matched.score : found.confidence,
    mode: design ? "design" : "workpiece",
    centerPx: found.centerPx,
    angleDeg: design ? matched.angleDeg : found.angleDeg,
    scale: design ? matched.scale : 1,
    cornersPx: found.cornersPx,
    widthPx: found.widthPx,
    heightPx: found.heightPx,
  };
}

export function mockCamShapeLine(templatePoints: readonly { x: number; y: number }[] = []): string | null {
  const result = mockCamShapeResult(templatePoints);
  return result ? encodeCamShape(result) : null;
}

function axis(line: string, letter: string): number | null {
  const match = line.match(new RegExp(`${letter}\\s*(-?\\d*\\.?\\d+)`, "i"));
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isFinite(value) ? value : null;
}
