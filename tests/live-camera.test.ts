import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cameraModelFromCorners, cameraPixelToArm, armToCameraPixel } from "../src/lib/mat-locate";
import { fitMatPose, inchToMatMm, matMmToArm, RULER_CORNERS, type MatTeachPoint } from "../src/lib/mat-pose";
import { describeUsbDevice, formatUsbInfo } from "../src/lib/camera-usb-info";
import { drawLiveOverlay, liveHandleHit } from "../src/lib/live-overlay";
import { liveCameraPaused } from "../src/lib/live-view";
import { placementCorners } from "../src/lib/placement";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

function taught(): MatTeachPoint[] {
  return RULER_CORNERS.map((corner) => {
    const mat = inchToMatMm(corner.inchX, corner.inchY);
    return { inchX: corner.inchX, inchY: corner.inchY, arm: { x: -80 + mat.x, y: 160 + mat.y } };
  });
}

describe("live HUENIT camera", () => {
  it("ships live view, overlay controls, and a shareable camera report", () => {
    expect(html).toMatch(/id="live-canvas"/);
    expect(html).toMatch(/Camera stays on the arm/);
    expect(html).toMatch(/Optional live view/);
    expect(html).toMatch(/id="auto-position"/);
    expect(html).toMatch(/id="live-connect-camera"/);
    expect(html).toMatch(/tour-preview-arm-3d\.jpg/);
    expect(html).toMatch(/2\.5 W diode/);
    expect(html).toMatch(/Don’t show again this session/);
    expect(liveCameraPaused({ running: true, frozen: false, lastFrameAt: 1000, now: 4001 })).toBe(true);
    expect(liveCameraPaused({ running: true, frozen: false, lastFrameAt: 1000, now: 3999 })).toBe(false);
    expect(liveCameraPaused({ running: true, frozen: true, lastFrameAt: 1000, now: 9000 })).toBe(false);
    expect(liveCameraPaused({ running: false, frozen: false, lastFrameAt: 1000, now: 9000 })).toBe(false);
    expect(html).toMatch(/Start optional live view/);
    expect(html).toMatch(/Move arm to camera view/);
    expect(html).toMatch(/Freeze frame/);
    expect(html).toMatch(/id="cam-report-share"/);
    expect(html).toMatch(/Share camera report/);
    expect(html).toMatch(/Capture boot output/);
    expect(html).toMatch(/Probe REPL/);
    expect(html).toMatch(/Capture test frames/);
    expect(html).toMatch(/not the phone camera/);
    expect(html).toMatch(/id="usb-info-copy"/);
  });

  it("maps a camera pixel to the arm and back, including yaw", () => {
    const pose = fitMatPose(taught())!;
    const cornersPx = [
      { x: 40, y: 200 },
      { x: 280, y: 200 },
      { x: 280, y: 40 },
      { x: 40, y: 40 },
    ];
    const model = cameraModelFromCorners(cornersPx, pose.pose, { x: 0, y: 180, z: 60 })!;
    const capture = { x: 0, y: 180, z: 60 };
    const arm = cameraPixelToArm({ x: 40, y: 200 }, model, capture)!;
    const expected = matMmToArm(pose.pose, inchToMatMm(0, 0));
    expect(arm.x).toBeCloseTo(expected.x, 3);
    expect(arm.y).toBeCloseTo(expected.y, 3);
    const pixel = armToCameraPixel(arm, model, capture)!;
    expect(pixel.x).toBeCloseTo(40, 2);
    expect(pixel.y).toBeCloseTo(200, 2);

    const yawed = { x: 180, y: 0, z: 60 };
    const turned = cameraPixelToArm({ x: 40, y: 200 }, model, yawed)!;
    const offset = { x: expected.x - 0, y: expected.y - 180 };
    expect(turned.x).toBeCloseTo(yawed.x - offset.y, 2);
    expect(turned.y).toBeCloseTo(yawed.y + offset.x, 2);
    const back = armToCameraPixel(turned, model, yawed)!;
    expect(back.x).toBeCloseTo(40, 2);
    expect(back.y).toBeCloseTo(200, 2);
    expect(cameraPixelToArm({ x: 40, y: 200 }, model, { x: 0, y: 180, z: 66 })).toBeNull();
  });

  it("names the camera chip and keeps the arm off the live-view path", () => {
    const camera = describeUsbDevice({
      vendorId: 0x0403,
      productId: 0x6001,
      manufacturer: "FTDI",
      product: "FT232",
      serial: "HUECAM",
      source: "usb",
    }, { installerApi: true, liveApi: true });
    expect(camera.role).toBe("camera");
    expect(camera.chip).toBe("FTDI");
    expect(camera.liveView).toBe(true);
    expect(camera.installer).toBe(true);
    const arm = describeUsbDevice({
      vendorId: 0x0403,
      productId: 0x6015,
      manufacturer: "FTDI",
      product: "HUENIT",
      serial: "HUEARM",
      source: "usb",
    }, { installerApi: true, liveApi: true });
    expect(arm.role).toBe("arm");
    expect(arm.liveView).toBe(false);
    const text = formatUsbInfo([camera, arm]);
    expect(text).toMatch(/VID:PID 0403:6001/);
    expect(text).toMatch(/Serial HUECAM/);
    expect(text).toMatch(/Live view supported/);
    expect(text).toMatch(/Live view not supported/);
  });

  it("hits the scale, rotate, and move handles on the live overlay", () => {
    const pose = fitMatPose(taught())!;
    const cornersPx = [
      { x: 40, y: 200 },
      { x: 280, y: 200 },
      { x: 280, y: 40 },
      { x: 40, y: 40 },
    ];
    const model = cameraModelFromCorners(cornersPx, pose.pose, { x: 0, y: 180, z: 60 })!;
    const placement = { centerX: -40, centerY: 200, widthMm: 40, heightMm: 30, rotationDeg: 0 };
    const input = {
      model,
      pose: { x: 0, y: 180, z: 60 },
      matPose: pose.pose,
      placement,
      designLines: null,
      designSize: null,
      workpiece: null,
    };
    const corners = placementCorners(placement).map((corner) => armToCameraPixel(corner, model, input.pose)!);
    expect(liveHandleHit(corners[2]!, input)).toBe("scale");
    const rotate = { x: (corners[2]!.x + corners[3]!.x) / 2, y: (corners[2]!.y + corners[3]!.y) / 2 - 16 };
    expect(liveHandleHit(rotate, input)).toBe("rotate");
    const center = armToCameraPixel({ x: placement.centerX, y: placement.centerY }, model, input.pose)!;
    expect(liveHandleHit(center, input)).toBe("move");
    expect(typeof drawLiveOverlay).toBe("function");
  });
});
