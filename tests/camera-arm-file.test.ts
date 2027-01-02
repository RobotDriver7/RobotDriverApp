import { describe, expect, it } from "vitest";
import {
  ARM_CAMERA_INSTALL_BLOCKED,
  cameraFileChunks,
  cameraFileMatches,
  cameraFileSum,
  cameraRelayLine,
  installCameraFilesThroughArm,
  type CameraRelay,
} from "../src/lib/camera-arm-file";

function fakeRelay(): CameraRelay & { files: Map<string, string>; lines: string[] } {
  const files = new Map<string, string>();
  const parts = new Map<string, string>();
  const backups = new Map<string, string>();
  const lines: string[] = [];
  const listeners = new Set<(line: string) => void>();
  const emit = (line: string) => {
    for (const listener of listeners) listener(line);
  };
  return {
    files,
    lines,
    onLine(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async command(line) {
      lines.push(line);
      const payload = line.replace(/^M118 P0 /, "");
      const bits = payload.split(" ");
      const name = bits[2] || "";
      let reply = "CAMERR file";
      if (bits[1] === "K") {
        if (files.has(name) && !backups.has(name)) backups.set(name, files.get(name) || "");
        reply = `CAMFILE OK K ${name}`;
      } else if (bits[1] === "B") {
        parts.set(name, "");
        reply = `CAMFILE OK B ${name}`;
      } else if (bits[1] === "D") {
        const hex = bits[5] || "";
        const text = hex.match(/../g)?.map((pair) => String.fromCharCode(Number.parseInt(pair, 16))).join("") || "";
        parts.set(name, (parts.get(name) || "") + text);
        reply = `CAMFILE OK D ${name} ${bits[3]}`;
      } else if (bits[1] === "E") {
        files.set(name, parts.get(name) || "");
        reply = `CAMFILE OK E ${name}`;
      } else if (bits[1] === "Q") {
        const text = files.get(name) || "";
        const bytes = new TextEncoder().encode(text);
        reply = `CAMFILE SUM ${name} ${bytes.length} ${cameraFileSum(bytes)}`;
      } else if (bits[1] === "U") {
        if (backups.has(name)) files.set(name, backups.get(name) || "");
        reply = `CAMFILE OK U ${name}`;
      } else if (bits[1] === "N") {
        reply = `CAMFILE AT ${name} 0`;
      }
      emit(reply);
      return { ok: true, lines: ["ok", reply] };
    },
  };
}

describe("arm relay camera files", () => {
  it("keeps each relay line short and names why a first install cannot use the arm", () => {
    const chunks = cameraFileChunks("bridge body ".repeat(20));
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(cameraRelayLine(`CAMFILE D bridge.py ${chunk.seq} ${chunk.sum} ${chunk.hex}`).length).toBeLessThanOrEqual(150);
    }
    expect(ARM_CAMERA_INSTALL_BLOCKED).toMatch(/REPL is the camera USB serial/);
    expect(ARM_CAMERA_INSTALL_BLOCKED).toMatch(/raw REPL bytes/);
    expect(ARM_CAMERA_INSTALL_BLOCKED).toMatch(/Plug the camera into the phone/);
    const stamp = "25\n";
    const bytes = new TextEncoder().encode(stamp);
    expect(cameraFileMatches({ size: bytes.length, sum: cameraFileSum(bytes) }, stamp)).toBe(true);
    expect(cameraFileMatches({ size: bytes.length, sum: cameraFileSum(bytes) }, "22\n")).toBe(false);
  });

  it("writes a file through the arm, checks the sum, and restores the backup after a failed write", async () => {
    const relay = fakeRelay();
    relay.files.set("main.py", "old main");
    await installCameraFilesThroughArm(relay, [{ name: "main.py", text: "new main script" }], () => undefined);
    expect(relay.files.get("main.py")).toBe("new main script");
    expect(relay.lines.some((line) => line.startsWith("M118 P0 CAMFILE K main.py"))).toBe(true);

    const broken = fakeRelay();
    broken.files.set("main.py", "old main");
    const original = broken.command.bind(broken);
    broken.command = async (line, timeout) => {
      if (line.includes("CAMFILE E")) return { ok: true, lines: ["CAMERR file_crc"] };
      return original(line, timeout);
    };
    await expect(installCameraFilesThroughArm(broken, [{ name: "main.py", text: "broken" }], () => undefined)).rejects.toThrow(/CAMERR|did not answer|did not match/);
    expect(broken.files.get("main.py")).toBe("old main");
  });
});
