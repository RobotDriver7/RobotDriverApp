import { describe, expect, it } from "vitest";
import { MockArmPort } from "../src/lib/mock-arm";
import { GcodeSession } from "../src/lib/session";
import { renderPhotoMat } from "../src/lib/mat-synth";
import {
  STOCK_CAMERA,
  chooseCameraPath,
  findOnStockFrame,
  parseLabCamOutput,
  parseYoloList,
} from "../src/lib/stock-camera";

describe("stock camera path", () => {
  it("does not claim the stock camera returns results through the arm", () => {
    expect(STOCK_CAMERA.returnsResultsOverArm).toBe(false);
    expect(STOCK_CAMERA.returnsMatCornersOverArm).toBe(false);
    expect(STOCK_CAMERA.returnsRotationOverArm).toBe(false);
  });

  it("finds the mock wood square on a stock-style frame", () => {
    const found = findOnStockFrame(renderPhotoMat());
    expect(found).not.toBeNull();
    expect(found!.piece.shape.kind).toBe("square");
    expect(found!.mat.orientationCertain).toBe(true);
  });

  it("prefers a stock frame, and uses the bridge only when it is enabled", () => {
    expect(chooseCameraPath({ mock: true, bridgeEnabled: false, bridgeHeard: false, stockFrame: false })).toBe("mock-stock");
    expect(chooseCameraPath({ mock: true, mockPicture: false, bridgeEnabled: false, bridgeHeard: false, stockFrame: false })).toBe("register");
    expect(chooseCameraPath({ mock: false, bridgeEnabled: false, bridgeHeard: true, stockFrame: true })).toBe("stock-frame");
    expect(chooseCameraPath({ mock: false, bridgeEnabled: true, bridgeHeard: true, stockFrame: false })).toBe("bridge");
    expect(chooseCameraPath({ mock: false, bridgeEnabled: false, bridgeHeard: true, stockFrame: false })).toBe("register");
  });

  it("parses stock YOLO and LAB result fields without inventing rotation", () => {
    const hits = parseYoloList([[1, 10, 20, 30, 40, [10, 20, 30, 40], 0.91]]);
    expect(hits).toHaveLength(1);
    expect(hits[0]!.rect).toEqual([10, 20, 30, 40]);
    const lab = parseLabCamOutput({ idx: 2, percent: 0.8, rect: [4, 5, 6, 7], class_name: "wood" });
    expect(lab?.className).toBe("wood");
    expect(lab?.rect).toEqual({ x: 4, y: 5, w: 6, h: 7 });
  });

  it("gets no camera reply from a mock stock camera", async () => {
    const port = new MockArmPort("stock");
    const session = new GcodeSession();
    await session.attach(port);
    const result = await session.command("M118 P0 CAMPING 1", 2000);
    expect(result.lines.join("\n")).not.toMatch(/CAMPONG/);
    await session.detach();
  });
});
