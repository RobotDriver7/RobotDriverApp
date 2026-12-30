import { describe, expect, it, vi } from "vitest";
import { NUS_RX, NUS_SERVICE, NUS_TX, rememberBleDevice, rememberedBleDevice } from "../src/lib/bluetooth";
import { circleOutline, qrRaster, rectangleBorder, textDesign } from "../src/lib/designs";
import { estimateJobSeconds, formatDuration } from "../src/lib/estimate";
import { focusForThickness } from "../src/lib/focus";
import { parseGcode } from "../src/lib/gcode";
import { polylinesToGcode, rasterToGcode } from "../src/lib/image-gcode";
import { setLaserDialect } from "../src/lib/laser";
import { countPasses } from "../src/lib/multipass";
import { qrModules } from "../src/lib/qr";
import { applySkew, rewriteMotionWithSkew } from "../src/lib/reference";
import { simulatePath } from "../src/lib/toolpath";
import { LaserWatchdog } from "../src/lib/watchdog";

describe("job tools", () => {
  it("repeats the path for each pass and steps Z down", () => {
    setLaserDialect("huenit");
    const gcode = polylinesToGcode(
      [{ points: [{ x: 0, y: 0 }, { x: 10, y: 0 }] }],
      { centerX: 0, centerY: 200, widthMm: 10, heightMm: 10, rotationDeg: 0 },
      {
        power: 0.4,
        scale: "s1000",
        feed: 1200,
        travelFeed: 3000,
        z: 1,
        designWidth: 10,
        designHeight: 10,
        passes: 3,
        zStepMm: 0.2,
      },
    );
    expect(countPasses(gcode)).toBe(3);
    expect(gcode).toContain("; PASS 1/3");
    expect(gcode).toContain("; PASS 3/3");
    expect(gcode).toContain("G0 Z1.00");
    expect(gcode).toContain("G0 Z0.80");
    expect(gcode).toContain("G0 Z0.60");
    const path = simulatePath(parseGcode(gcode).commands, { x: 0, y: 180, z: 0 }, "s1000");
    const burns = path.segments.filter((segment) => segment.burn);
    expect(burns.length).toBe(3);
    expect(burns[0]!.to.z).toBeCloseTo(1, 5);
    expect(burns[2]!.to.z).toBeCloseTo(0.6, 5);
  });

  it("repeats raster burns once per pass", () => {
    const pixels = new Uint8ClampedArray(4 * 4 * 4);
    for (let i = 0; i < pixels.length; i += 4) {
      pixels[i + 3] = 255;
    }
    const gcode = rasterToGcode(pixels, 4, 4, {
      placement: { centerX: 0, centerY: 200, widthMm: 10, heightMm: 2, rotationDeg: 0 },
      power: 0.4,
      scale: "s1000",
      feed: 1200,
      travelFeed: 3000,
      z: 0,
      threshold: 140,
      mode: "threshold",
      lineIntervalMm: 1,
      passes: 2,
      zStepMm: 0.1,
    });
    expect(countPasses(gcode)).toBe(2);
    expect(gcode.split("\n").filter((line) => line.startsWith("G1 ")).length).toBe(4);
  });

  it("builds a QR matrix with finder patterns and a filled raster", () => {
    const modules = qrModules("HUENIT");
    expect(modules.length).toBe(21);
    expect(modules[0]![0]).toBe(true);
    expect(modules[0]![6]).toBe(true);
    expect(modules[3]![3]).toBe(true);
    expect(modules[0]![7]).toBe(false);
    const raster = qrRaster("HUENIT", 4);
    expect(raster.width).toBe((21 + 4) * 4);
    expect(raster.data[0]).toBe(255);
  });

  it("makes stroke text and quick shapes", () => {
    const text = textDesign("HI", 10);
    expect(text.lines.length).toBeGreaterThan(2);
    expect(rectangleBorder(20, 10)[0]!.points.length).toBe(5);
    expect(circleOutline(20)[0]!.points.length).toBeGreaterThan(16);
  });

  it("estimates job time from path length and feed", () => {
    const estimate = estimateJobSeconds(parseGcode("G90\nG0 X0 Y180\nM1601 S400\nG1 X10 Y180 F1200\nM1601 S0\n").commands);
    expect(estimate.moves).toBe(2);
    expect(estimate.burns).toBe(1);
    expect(estimate.seconds).toBeGreaterThan(0.4);
    expect(formatDuration(75)).toBe("1m 15s");
  });

  it("corrects a measured skew and raises focus with thickness", () => {
    const moved = applySkew({ x: 10, y: 20 }, { measured: { x: 0, y: 0 }, expected: { x: 2, y: -1 } });
    expect(moved).toEqual({ x: 12, y: 19 });
    const rewritten = rewriteMotionWithSkew("G1 X10 Y20 F1200\n", {
      measured: { x: 0, y: 0 },
      expected: { x: 2, y: -1 },
    });
    expect(rewritten).toContain("X12.00");
    expect(rewritten).toContain("Y19.00");
    expect(focusForThickness(1, 3, 6).focusZ).toBeCloseTo(4, 5);
  });

  it("trips the laser watchdog when motion stops", () => {
    vi.useFakeTimers();
    const trip = vi.fn();
    const dog = new LaserWatchdog(8000, trip);
    dog.setLaser(true);
    vi.advanceTimersByTime(7999);
    expect(trip).not.toHaveBeenCalled();
    dog.kick();
    vi.advanceTimersByTime(7999);
    expect(trip).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2);
    expect(trip).toHaveBeenCalledTimes(1);
    dog.stop();
    vi.useRealTimers();
  });

  it("remembers the Nordic UART ids used by firmware 2.1.0", () => {
    expect(NUS_SERVICE).toBe("6e400001-b5a3-f393-e0a9-e50e24dcca9e");
    expect(NUS_RX).toBe("6e400002-b5a3-f393-e0a9-e50e24dcca9e");
    expect(NUS_TX).toBe("6e400003-b5a3-f393-e0a9-e50e24dcca9e");
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        setItem: (key: string, value: string) => store.set(key, value),
        getItem: (key: string) => store.get(key) ?? null,
      },
    });
    rememberBleDevice("abc", "HUENIT_12AF");
    expect(rememberedBleDevice()).toEqual({ id: "abc", name: "HUENIT_12AF" });
  });
});
