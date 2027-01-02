import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  LANDSCAPE_STORAGE_KEY,
  isLandscapeViewport,
  landscapeDataset,
  phoneLikeViewport,
  readLandscapeAllowed,
  shouldHoldPortrait,
  writeLandscapeAllowed,
} from "../src/lib/orientation";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
const manifest = readFileSync(new URL("../android/app/src/main/AndroidManifest.xml", import.meta.url), "utf8");
const activity = readFileSync(new URL("../android/app/src/main/java/bot/grok/robotdriver/MainActivity.java", import.meta.url), "utf8");
const plugin = readFileSync(new URL("../android/app/src/main/java/bot/grok/robotdriver/RobotDriverLinkPlugin.java", import.meta.url), "utf8");
const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");

function memoryStore(initial: Record<string, string> = {}) {
  const data = { ...initial };
  return {
    getItem: (key: string) => (key in data ? data[key]! : null),
    setItem: (key: string, value: string) => {
      data[key] = value;
    },
  };
}

describe("jog controls and landscape lock", () => {
  it("defaults landscape off and keeps portrait locked until Help allows it", () => {
    const store = memoryStore();
    expect(readLandscapeAllowed(store)).toBe(false);
    writeLandscapeAllowed(true, store);
    expect(store.getItem(LANDSCAPE_STORAGE_KEY)).toBe("1");
    expect(readLandscapeAllowed(store)).toBe(true);
    expect(landscapeDataset(false)).toBe("off");
    expect(shouldHoldPortrait(false, true)).toBe(true);
    expect(shouldHoldPortrait(true, true)).toBe(false);
    expect(shouldHoldPortrait(false, false)).toBe(false);
    expect(phoneLikeViewport({ matchMedia: () => ({ matches: true }), innerWidth: 390, innerHeight: 844 })).toBe(true);
    expect(phoneLikeViewport({ matchMedia: () => ({ matches: false }), innerWidth: 1280, innerHeight: 800 })).toBe(false);
    expect(isLandscapeViewport({ innerWidth: 844, innerHeight: 390 })).toBe(true);
  });

  it("ships a circular XY pad, Z rocker, step chips, and a Jog Stop", () => {
    expect(html).toMatch(/class="jog-pad xy-pad"/);
    expect(html).toMatch(/data-jog="Y\+"/);
    expect(html).toMatch(/data-jog="X\+Y\+"/);
    expect(html).toMatch(/class="z-rocker jog-z"/);
    expect(html).toMatch(/id="jog-stop"/);
    expect(html).toMatch(/id="step-seg"/);
    expect(html).toMatch(/value="0.1">0\.1 mm/);
    expect(html).toMatch(/id="allow-landscape"/);
    expect(html).toMatch(/Allow landscape/);
    expect(html).toMatch(/id="rotate-lock"/);
    expect(html).toMatch(/id="home"/);
    expect(html).toMatch(/Confirm the shown position matches the arm/);
    expect(css).toMatch(/\.xy-wedge/);
    expect(css).toMatch(/clip-path: polygon/);
    expect(css).toMatch(/--jog-xy:/);
    expect(css).toMatch(/--jog-z:/);
    expect(css).toMatch(/--jog-laser:/);
    expect(css).toMatch(/html\[data-landscape="on"\] \.jog-deck/);
    expect(css).toMatch(/safe-area-inset-top/);
    expect(css).toMatch(/repeat\(5, minmax\(0, 1fr\)\)/);
    expect(css).toMatch(/body:has\(#tab-arm:not\(\.hidden\)\) \.estop/);
    expect(main).toMatch(/refuseUncertainJog/);
    expect(main).toMatch(/jogTapInFlight/);
    expect(main).toMatch(/jogHoldSpeedMmS/);
    expect(main).toMatch(/navigator\.vibrate/);
  });

  it("locks the Android shell to portrait until landscape is allowed", () => {
    expect(manifest).toMatch(/android:screenOrientation="portrait"/);
    expect(manifest).toMatch(/android.permission.VIBRATE/);
    expect(activity).toMatch(/SCREEN_ORIENTATION_PORTRAIT/);
    expect(plugin).toMatch(/setAllowLandscape/);
    expect(plugin).toMatch(/SCREEN_ORIENTATION_FULL_USER/);
    expect(plugin).toMatch(/allow-landscape/);
  });
});
