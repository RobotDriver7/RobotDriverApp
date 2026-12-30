import { describe, expect, it } from "vitest";
import {
  BLE_LINE_DROP_AFTER,
  CAMERA_JOB_LINE_BUDGET,
  assembleCameraJob,
  cameraJobGcode,
  cameraJobStopLines,
  cameraJobUploadLines,
  cameraRegLine,
  checksum16,
  fitCameraJob,
  packDesign,
} from "../src/lib/camera-job";
import { MockArmPort } from "../src/lib/mock-arm";
import { GcodeSession } from "../src/lib/session";
import { defaultSampleMatPose } from "../src/lib/mat-pose";

const square = {
  width: 20,
  height: 10,
  lines: [{ points: [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 10 }, { x: 0, y: 10 }, { x: 0, y: 0 }] }],
};

describe("camera-run job", () => {
  it("keeps every upload line inside the Bluetooth line budget", () => {
    const lines = cameraJobUploadLines(square, { powerS: 700, feed: 1800, z: 1.2, marginMm: 3, pointerS: 5 });
    expect(lines[0]).toBe("M118 P0 CAMJOB BEGIN");
    expect(lines.at(-1)).toBe("M118 P0 CAMJOB RUN");
    for (const line of lines) {
      expect(line.length).toBeLessThanOrEqual(CAMERA_JOB_LINE_BUDGET);
      expect(line.length).toBeLessThanOrEqual(BLE_LINE_DROP_AFTER);
    }
    const chunks = lines.filter((line) => line.includes(" CAMJOB D ")).map((line) => line.split(" ").at(-1)!);
    const end = lines.find((line) => line.includes(" CAMJOB END "))!;
    const sum = Number(end.split(" ").at(-1));
    expect(assembleCameraJob(chunks, sum)?.width).toBe(20);
    expect(checksum16(packDesign(square))).toBe(sum);
  });

  it("rejects a damaged upload", () => {
    const lines = cameraJobUploadLines(square, { powerS: 400, feed: 1200, z: 0, marginMm: 3, pointerS: 4 });
    const chunks = lines.filter((line) => line.includes(" CAMJOB D ")).map((line) => line.split(" ").at(-1)!);
    expect(assembleCameraJob(chunks, 1)).toBeNull();
  });

  it("fits and rotates the design inside the workpiece margin", () => {
    const fitted = fitCameraJob(square, { center: { x: 10, y: 200 }, widthMm: 40, heightMm: 30, angleDeg: 90 }, 3);
    expect(fitted).not.toBeNull();
    expect(fitted!.widthMm).toBeLessThanOrEqual(34);
    expect(fitted!.heightMm).toBeLessThanOrEqual(24);
    const gcode = cameraJobGcode(fitted!, { powerS: 700, feed: 1500, z: 2, marginMm: 3, pointerS: 9 });
    expect(gcode[0]).toBe("G21");
    expect(gcode.some((line) => line === "M1601 S5")).toBe(true);
    expect(gcode.some((line) => line === "M1601 S700")).toBe(true);
    expect(gcode.at(-2)).toBe("M1601 S0");
    expect(gcode.at(-1)).toBe("M1601 S-2");
    expect(gcode.some((line) => line.includes("G28"))).toBe(false);
  });

  it("stops the arm directly and cancels the camera job", () => {
    expect(cameraJobStopLines()).toEqual(["M1601 S0", "M4100", "M118 P0 CAMJOB STOP", "M1601 S0", "M1601 S-2"]);
  });

  it("runs a mock camera job after registration and a chunked upload", async () => {
    const port = new MockArmPort();
    const session = new GcodeSession();
    await session.attach(port);
    const pose = defaultSampleMatPose().pose;
    await session.command(cameraRegLine(pose), 3000);
    for (const line of cameraJobUploadLines(square, { powerS: 500, feed: 1600, z: 1, marginMm: 3, pointerS: 5 })) {
      await session.command(line, 3000);
    }
    expect(port.cameraMoves.some((line) => line.startsWith("G1 "))).toBe(true);
    expect(port.cameraMoves.at(-1)).toBe("M1601 S-2");
    await session.command("M118 P0 CAMJOB STOP", 3000);
    await session.detach();
  });
});
