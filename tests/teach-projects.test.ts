import { describe, expect, it } from "vitest";
import { detectFace, trackColor } from "../src/lib/builtin-vision";
import { TEACH_PROJECTS, teachProject } from "../src/lib/teach-projects";
import { cameraSnapshotScript, parseCameraSnapshot } from "../src/lib/camera-install";
import { mockCameraJpeg } from "../src/lib/mock-jpeg";

function fill(width: number, height: number, color: [number, number, number]): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = color[0];
    data[i + 1] = color[1];
    data[i + 2] = color[2];
    data[i + 3] = 255;
  }
  return data;
}

describe("teach projects and camera snapshot", () => {
  it("ships the guided projects and built-in detectors", () => {
    expect(TEACH_PROJECTS.map((project) => project.id)).toEqual(["cars", "shapes", "colors", "faces", "hands", "custom"]);
    expect(teachProject("colors")?.builtin).toBe("color");
    expect(teachProject("faces")?.builtin).toBe("face");
    const red = trackColor(fill(40, 30, [210, 30, 30]), 40, 30);
    expect(red?.label).toBe("red");
    const face = fill(48, 48, [20, 80, 30]);
    for (let y = 10; y < 34; y++) {
      for (let x = 14; x < 34; x++) {
        const i = (y * 48 + x) * 4;
        face[i] = 196;
        face[i + 1] = 140;
        face[i + 2] = 110;
      }
    }
    expect(detectFace(face, 48, 48)?.label).toBe("face");
  });

  it("reads a snapshot reply back into a JPEG", () => {
    expect(cameraSnapshotScript()).toMatch(/sensor\.snapshot/);
    expect(cameraSnapshotScript()).not.toMatch(/G28/);
    const jpeg = mockCameraJpeg();
    let binary = "";
    for (const value of jpeg) binary += String.fromCharCode(value);
    const encoded = btoa(binary);
    const lines = [`SNAP ${jpeg.length}`];
    for (let offset = 0; offset < encoded.length; offset += 76) lines.push(encoded.slice(offset, offset + 76));
    lines.push("END");
    const parsed = parseCameraSnapshot(lines.join("\n"));
    expect(parsed.length).toBe(jpeg.length);
    expect(parsed[0]).toBe(0xff);
    expect(parsed[1]).toBe(0xd8);
  });
});
